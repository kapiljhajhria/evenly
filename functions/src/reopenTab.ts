import { FieldValue, type Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { Expense, Group, Tab } from '@app/shared';
import { isDeleted, settleOf } from '@app/shared';
import { groupRef, tabsRef, db } from './common.js';
import { assertMayManageTab, tabExpenseSnaps } from './tabs.js';
import { guardCall } from './abuse.js';

/** Two writes per expense (it and its history entry) must stay under a transaction's 500. */
const MAX_EXPENSES = 240;

/**
 * Undo settling a tab: soft-delete every expense it wrote and open the tab
 * again, in ONE transaction, so the group never holds both the tab's
 * expenses and an open tab that could be settled a second time.
 *
 * Each expense is deleted the way a manual delete would be — a history entry,
 * kept on the Deleted page — and onExpenseWrite takes it out of the balances.
 * They keep their tabId, so updateExpense will not restore them on their own:
 * settling again writes fresh ones.
 */
export const reopenTab = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await guardCall(request.auth.uid);
  const { groupId, tabId } = (request.data ?? {}) as { groupId?: unknown; tabId?: unknown };
  if (typeof groupId !== 'string' || groupId === '' || typeof tabId !== 'string' || tabId === '') {
    throw new HttpsError('invalid-argument', 'groupId and tabId are required.');
  }
  const uid = request.auth.uid;

  return db.runTransaction(async (tx) => {
    const [groupSnap, tabSnap] = await tx.getAll(groupRef(groupId), tabsRef(groupId).doc(tabId));
    const group = groupSnap!.data() as Group<Timestamp> | undefined;
    const tab = tabSnap!.data() as Tab<Timestamp> | undefined;
    if (!group) throw new HttpsError('not-found', 'That group no longer exists.');
    if (!group.uids.includes(uid)) throw new HttpsError('permission-denied', 'You are not in this group.');
    if (group.status !== 'active') throw new HttpsError('failed-precondition', 'This group is closed, so it is read-only.');
    if (!tab) throw new HttpsError('not-found', 'That tab no longer exists.');
    if (tab.status !== 'settled') throw new HttpsError('failed-precondition', 'This tab is already open.');

    const snaps = await tabExpenseSnaps(tx, groupId, tab);
    // Reopening without taking the expenses back would let the tab be settled twice. Found
    // but already deleted is fine (someone removed them by hand); found nothing at all is not.
    if (snaps.length === 0) {
      throw new HttpsError(
        'failed-precondition',
        'Could not find the expenses this tab added, so it stays settled rather than risk counting them twice.',
      );
    }
    const all = snaps.map((s) => s.data() as Expense<Timestamp>);
    const live = snaps.filter((s) => !isDeleted(s.data() as Expense<Timestamp>));
    if (live.length > MAX_EXPENSES) {
      throw new HttpsError('failed-precondition', `This tab wrote ${live.length} expenses, too many to undo at once.`);
    }
    const settle = settleOf(tab, all);
    await assertMayManageTab(tx, groupId, group, uid, all, settle);

    for (const snap of live) {
      tx.set(snap.ref.collection('history').doc(), {
        editedBy: uid,
        editedAt: FieldValue.serverTimestamp(),
        before: { deleted: false },
        reason: 'tab-reopened',
      });
      tx.update(snap.ref, {
        deletedAt: FieldValue.serverTimestamp(),
        deletedBy: uid,
        // Older tabs' expenses learn their tab here, so the lock covers them from now on.
        tabId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    // Already deleted by hand: nothing to delete, but they too must not be restorable
    // into a second copy once the tab is settled again.
    for (const snap of snaps) {
      const expense = snap.data() as Expense<Timestamp>;
      if (isDeleted(expense) && !expense.tabId) tx.update(snap.ref, { tabId });
    }
    tx.update(tabSnap!.ref, {
      status: 'open',
      paidPaise: null,
      endDate: null,
      settledAt: null,
      expenseIds: FieldValue.delete(),
      // Kept, so settling again starts from the same payer, split and amount.
      settle: settle ?? null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { removed: live.length };
  });
});
