import type { DocumentSnapshot, QueryDocumentSnapshot, Timestamp, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Expense, Group, Member, Tab, TabSettle } from '@app/shared';
import { expensesRef, membersRef, tabsRef } from './common.js';

/**
 * A settled tab's expenses. Tabs record their ids; tabs settled before that
 * are found by what the settle batch gave every expense it wrote: the tab's
 * name as description and exactly the tab's settle time as createdAt.
 * Deleted ones are included — callers decide what to do with them.
 */
export async function tabExpenseSnaps(
  tx: Transaction,
  groupId: string,
  tab: Tab<Timestamp>,
): Promise<(DocumentSnapshot | QueryDocumentSnapshot)[]> {
  if (tab.expenseIds) {
    if (tab.expenseIds.length === 0) return [];
    const snaps = await tx.getAll(...tab.expenseIds.map((id) => expensesRef(groupId).doc(id)));
    return snaps.filter((s) => s.exists);
  }
  if (!tab.settledAt) return [];
  const query = expensesRef(groupId).where('description', '==', tab.name).where('createdAt', '==', tab.settledAt);
  return (await tx.get(query)).docs;
}

/**
 * The tab an expense came from, if any: by its tabId, or — for tabs settled
 * before expenses carried one — a settled tab with its name settled at
 * exactly its creation time. null for every ordinary expense.
 */
export async function tabOfExpense(
  tx: Transaction,
  groupId: string,
  expense: Expense<Timestamp>,
): Promise<{ id: string; name: string } | null> {
  if (expense.tabId) {
    const snap = await tx.get(tabsRef(groupId).doc(expense.tabId));
    return { id: expense.tabId, name: (snap.data() as Tab<Timestamp> | undefined)?.name ?? expense.description };
  }
  if (expense.type !== 'expense' || !expense.createdAt) return null;
  const found = await tx.get(
    tabsRef(groupId)
      .where('name', '==', expense.description)
      .where('settledAt', '==', expense.createdAt)
      .limit(1),
  );
  const doc = found.docs[0];
  return doc ? { id: doc.id, name: expense.description } : null;
}

/** How a tab was settled: stored on newer tabs, read back from its expenses on older ones. */
export function settleOf(tab: Tab<Timestamp>, expenses: readonly Expense<Timestamp>[]): TabSettle | null {
  if (tab.settle) return tab.settle;
  const sample = expenses[0];
  if (!sample || tab.paidPaise === null) return null;
  return { paidBy: sample.paidBy, splitWith: sample.splits.map((s) => s.memberId), paidPaise: tab.paidPaise };
}

/**
 * Changing a settled tab changes its expenses, so the same people who may
 * delete an expense by hand: its payer (or, while their slot is unclaimed,
 * whoever recorded it), or the group creator.
 */
export async function assertMayManageTab(
  tx: Transaction,
  groupId: string,
  group: Group<Timestamp>,
  uid: string,
  expenses: readonly Expense<Timestamp>[],
  settle: TabSettle | null,
): Promise<void> {
  if (group.createdBy === uid) return;
  const payerId = settle?.paidBy ?? expenses[0]?.paidBy;
  if (!payerId) throw new HttpsError('failed-precondition', 'This tab has no expenses to change.');
  const payer = (await tx.get(membersRef(groupId).doc(payerId))).data() as Member<Timestamp> | undefined;
  const payerUid = payer?.uid ?? null;
  const recordedByCaller = expenses.length > 0 && expenses.every((e) => e.createdBy === uid);
  if (payerUid === uid || (payerUid === null && recordedByCaller)) return;
  throw new HttpsError('permission-denied', 'Only the person who paid the tab, or the group creator, can change it now that it is settled.');
}
