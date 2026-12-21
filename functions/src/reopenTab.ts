import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { Expense, Group, Member, Tab } from '@app/shared';
import { isDeleted } from '@app/shared';
import { expensesRef, membersRef, groupRef, tabsRef, db } from './common.js';

/** Two writes per expense (it and its history entry) must stay under a transaction's 500. */
const MAX_EXPENSES = 240;

/**
 * Undo settling a tab: soft-delete every expense it wrote and open the tab
 * again, in ONE transaction, so the group never holds both the tab's
 * expenses and an open tab that could be settled a second time.
 *
 * Each expense is deleted exactly as a manual delete would be — same rule
 * (the payer, or the group creator), a history entry, kept on the Deleted
 * page — and onExpenseWrite takes it out of the balances.
 */
export const reopenTab = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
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

    // Tabs settled before expenseIds were stored: their expenses were written in the settle
    // batch, so they carry the tab's name and exactly the tab's settle time as createdAt.
    const expenseSnaps = tab.expenseIds
      ? tab.expenseIds.length === 0
        ? []
        : (await tx.getAll(...tab.expenseIds.map((id) => expensesRef(groupId).doc(id)))).filter((s) => s.exists)
      : tab.settledAt
        ? (
            await tx.get(
              expensesRef(groupId).where('description', '==', tab.name).where('createdAt', '==', tab.settledAt),
            )
          ).docs
        : [];
    // Reopening without taking the expenses back would let the tab be settled twice. Found
    // but already deleted is fine (someone removed them by hand); found nothing at all is not.
    if (expenseSnaps.length === 0) {
      throw new HttpsError(
        'failed-precondition',
        'Could not find the expenses this tab added, so it stays settled rather than risk counting them twice.',
      );
    }
    const live = expenseSnaps.filter((s) => !isDeleted(s.data() as Expense<Timestamp>));
    if (live.length > MAX_EXPENSES) {
      throw new HttpsError('failed-precondition', `This tab wrote ${live.length} expenses, too many to undo at once.`);
    }

    // Same rule as deleting each one by hand: its payer, or the group creator.
    const payerUids = new Map<string, string | null>();
    for (const snap of live) {
      const expense = snap.data() as Expense<Timestamp>;
      if (!payerUids.has(expense.paidBy)) {
        const member = (await tx.get(membersRef(groupId).doc(expense.paidBy))).data() as Member<Timestamp> | undefined;
        payerUids.set(expense.paidBy, member?.uid ?? null);
      }
      const payerUid = payerUids.get(expense.paidBy);
      const owns = payerUid === uid || (payerUid === null && expense.createdBy === uid);
      if (!owns && group.createdBy !== uid) {
        throw new HttpsError(
          'permission-denied',
          'Only the person who paid the tab, or the group creator, can undo settling it.',
        );
      }
    }

    for (const snap of live) {
      tx.set(snap.ref.collection('history').doc(), {
        editedBy: uid,
        editedAt: FieldValue.serverTimestamp(),
        before: { deleted: false },
        reason: 'tab-reopened',
      });
      tx.update(snap.ref, { deletedAt: FieldValue.serverTimestamp(), deletedBy: uid, updatedAt: FieldValue.serverTimestamp() });
    }
    tx.update(tabSnap!.ref, {
      status: 'open',
      paidPaise: null,
      endDate: null,
      settledAt: null,
      expenseIds: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { removed: live.length };
  });
});
