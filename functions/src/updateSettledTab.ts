import { FieldValue, type Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { Expense, Group, StoredTab, TabBill } from '@app/shared';
import {
  cleanTabBill, groupCurrency, isDeleted, moneyIn, MAX_TAB_BILLS, normalizeTab, planTabResettle, settleOf, TabError, tabExpenseFields, tabExpenses,
} from '@app/shared';
import { expensesRef, groupRef, tabsRef, db } from './common.js';
import { assertMayManageTab, tabExpenseSnaps } from './tabs.js';
import { guardCall } from './abuse.js';

/** Writes per expense at most two (it and its history entry); a transaction allows 500. */
const MAX_EXPENSES = 240;

/** Only what a bill must look like before cleanTabBill checks its content. */
function isBillShape(value: unknown): value is TabBill {
  const bill = value as TabBill;
  return (
    typeof bill === 'object' && bill !== null &&
    typeof bill.id === 'string' && bill.id.length > 0 && bill.id.length <= 64 &&
    typeof bill.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bill.date) &&
    (bill.time === null || (typeof bill.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(bill.time))) &&
    typeof bill.label === 'string' &&
    Array.isArray(bill.items) &&
    bill.items.every(
      (item) =>
        typeof item === 'object' && item !== null &&
        typeof item.name === 'string' && typeof item.category === 'string' &&
        (item.pricePaise === null || typeof item.pricePaise === 'number') &&
        (item.qty === undefined || typeof item.qty === 'number'),
    )
  );
}

/**
 * Change the bills of a settled tab without undoing it. What was paid does
 * not change — only how it divides between days and categories — so the
 * same paid total is spread again with the same payer and split, and the
 * tab's expenses are brought in line in ONE transaction:
 *
 *  - same day and category as before → updated in place (id, comments and
 *    receipts kept), and only if its amount or note actually moved;
 *  - a new day or category → a new expense;
 *  - a day or category that is gone → soft-deleted.
 *
 * A purely cosmetic edit (a quantity that leaves the line amount alone)
 * therefore touches no expense at all. Changing what was paid, the payer
 * or the split is still "undo settle", deliberately: that is a new deal.
 */
export const updateSettledTab = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await guardCall(request.auth.uid);
  const { groupId, tabId, bills } = (request.data ?? {}) as { groupId?: unknown; tabId?: unknown; bills?: unknown };
  if (typeof groupId !== 'string' || groupId === '' || typeof tabId !== 'string' || tabId === '') {
    throw new HttpsError('invalid-argument', 'groupId and tabId are required.');
  }
  if (!Array.isArray(bills) || bills.length === 0 || bills.length > MAX_TAB_BILLS || !bills.every(isBillShape)) {
    throw new HttpsError('invalid-argument', 'Those bills are not in a shape a tab can hold.');
  }
  const uid = request.auth.uid;

  return db.runTransaction(async (tx) => {
    const [groupSnap, tabSnap] = await tx.getAll(groupRef(groupId), tabsRef(groupId).doc(tabId));
    const group = groupSnap!.data() as Group<Timestamp> | undefined;
    const stored = tabSnap!.data() as StoredTab<Timestamp> | undefined;
    if (!group) throw new HttpsError('not-found', 'That group no longer exists.');
    if (!group.uids.includes(uid)) throw new HttpsError('permission-denied', 'You are not in this group.');
    if (group.status !== 'active') throw new HttpsError('failed-precondition', 'This group is closed, so it is read-only.');
    if (!stored) throw new HttpsError('not-found', 'That tab no longer exists.');
    if (stored.status !== 'settled' || stored.paidPaise === null) {
      throw new HttpsError('failed-precondition', 'This tab is open; its bills are edited directly.');
    }
    const tab = normalizeTab(stored, stored.startDate ?? '0000-00-00');

    // The new bills, checked exactly as the app checks them, and kept inside the stay.
    let cleaned: TabBill[];
    try {
      cleaned = bills.map((bill) => {
        const out = cleanTabBill(bill, tab);
        if (tab.endDate && out.date > tab.endDate) {
          throw new TabError('This bill is dated after the tab was settled. Undo settling to extend it.');
        }
        return out;
      });
    } catch (err) {
      throw new HttpsError('invalid-argument', (err as Error).message);
    }
    if (new Set(cleaned.map((b) => b.id)).size !== cleaned.length) {
      throw new HttpsError('invalid-argument', 'Two bills share an id.');
    }
    cleaned.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time ?? '') < (b.time ?? '') ? -1 : 1));

    const money = moneyIn(groupCurrency(group));
    let next;
    try {
      next = tabExpenses(tab.paidPaise!, cleaned, money);
    } catch (err) {
      throw new HttpsError(
        'invalid-argument',
        `${(err as Error).message} What you paid stays ${money.full(tab.paidPaise!)}; to change it, undo settling instead.`,
      );
    }
    if (next.length > MAX_EXPENSES) throw new HttpsError('invalid-argument', 'That is too many expenses for one tab.');

    const snaps = await tabExpenseSnaps(tx, groupId, tab);
    const all = snaps.map((s) => ({ ref: s.ref, data: s.data() as Expense<Timestamp> }));
    const live = all.filter((e) => !isDeleted(e.data));
    const settle = settleOf(tab, all.map((e) => e.data));
    if (!settle) {
      throw new HttpsError('failed-precondition', 'Could not tell how this tab was settled. Undo settling and settle it again.');
    }
    await assertMayManageTab(tx, groupId, group, uid, all.map((e) => e.data), settle);

    const plan = planTabResettle(
      live.map((e) => ({
        id: e.ref.id,
        date: e.data.date,
        category: e.data.category ?? null,
        amountPaise: e.data.amountPaise,
        note: e.data.note ?? null,
      })),
      next,
    );
    const liveById = new Map(live.map((e) => [e.ref.id, e]));
    const fields = (expense: (typeof next)[number]) =>
      tabExpenseFields({ tabId, tabName: tab.name, expense, settle, createdBy: uid });

    const ids: string[] = [];
    let updated = 0;
    for (const { id, expense, changed } of plan.update) {
      const { ref, data } = liveById.get(id)!;
      ids.push(id);
      if (!changed) {
        // Untouched, but an older tab's expense learns its tab so the lock covers it.
        if (!data.tabId) tx.update(ref, { tabId });
        continue;
      }
      const { amountPaise, splits, note } = fields(expense);
      tx.set(ref.collection('history').doc(), {
        editedBy: uid,
        editedAt: FieldValue.serverTimestamp(),
        before: { amountPaise: data.amountPaise, splits: data.splits, note: data.note ?? null },
        reason: 'tab-edited',
      });
      tx.update(ref, {
        amountPaise,
        splits,
        splitType: 'equal',
        note,
        tabId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      updated += 1;
    }
    for (const expense of plan.create) {
      const ref = expensesRef(groupId).doc();
      ids.push(ref.id);
      tx.create(ref, { ...fields(expense), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    for (const id of plan.remove) {
      const { ref } = liveById.get(id)!;
      tx.set(ref.collection('history').doc(), {
        editedBy: uid,
        editedAt: FieldValue.serverTimestamp(),
        before: { deleted: false },
        reason: 'tab-edited',
      });
      tx.update(ref, {
        deletedAt: FieldValue.serverTimestamp(),
        deletedBy: uid,
        tabId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    // Deleted by hand before tabs were locked: tag them, so they cannot be restored into a second copy.
    for (const { ref, data } of all) {
      if (isDeleted(data) && !data.tabId) tx.update(ref, { tabId });
    }
    tx.update(tabSnap!.ref, {
      bills: cleaned,
      days: FieldValue.delete(),
      expenseIds: ids,
      settle,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { updated, created: plan.create.length, removed: plan.remove.length };
  });
});
