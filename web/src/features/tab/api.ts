import { useEffect, useState } from 'react';
import {
  addDoc, deleteDoc, deleteField, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch,
  type QueryDocumentSnapshot, type Timestamp,
} from 'firebase/firestore';
import { localDateString, normalizeTab, tabExpenseFields, tabExpenses, type StoredTab, type Tab, type TabBill, type WithId } from '@app/shared';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../lib/firebase.js';
import { expensesCol, tabDoc, tabsCol } from '../../lib/paths.js';

export type TabWithId = WithId<Tab<Timestamp>>;

/** A stored tab in the current shape, whichever shape it was saved in. */
export function tabFromDoc(d: QueryDocumentSnapshot): TabWithId {
  const raw = d.data() as StoredTab<Timestamp>;
  // A tab saved before start dates existed starts on its first bill, or the day it was opened.
  const opened = raw.createdAt ? localDateString(raw.createdAt.toDate()) : localDateString();
  return { id: d.id, ...normalizeTab(raw, opened) };
}

/** Every tab in the group, once (for exports). */
export async function fetchTabs(groupId: string): Promise<TabWithId[]> {
  const snap = await getDocs(query(tabsCol(groupId), orderBy('createdAt', 'asc')));
  return snap.docs.map(tabFromDoc);
}

export async function createTab(groupId: string, name: string, startDate: string, uid: string): Promise<string> {
  const ref = await addDoc(tabsCol(groupId), {
    name: name.trim(),
    createdBy: uid,
    status: 'open',
    bills: [],
    startDate,
    endDate: null,
    paidPaise: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    settledAt: null,
  });
  return ref.id;
}

/** Also drops `days`, so a tab saved in the old shape moves to bills on its first edit. */
export async function saveTabBills(groupId: string, tabId: string, bills: TabBill[]): Promise<void> {
  await updateDoc(tabDoc(groupId, tabId), { bills, days: deleteField(), updatedAt: serverTimestamp() });
}

export async function saveTabStartDate(groupId: string, tabId: string, startDate: string): Promise<void> {
  await updateDoc(tabDoc(groupId, tabId), { startDate, updatedAt: serverTimestamp() });
}

/** Only an open tab, by whoever opened it. Settled tabs stay as the record. */
export async function deleteTab(groupId: string, tabId: string): Promise<void> {
  await deleteDoc(tabDoc(groupId, tabId));
}

/**
 * One expense per day and category, dated that day, plus the tab marked
 * settled — all in one batch, so a failure never leaves half of it recorded.
 */
export async function settleTab(args: {
  groupId: string;
  tab: TabWithId;
  paidPaise: number;
  endDate: string;
  paidBy: string;
  splitWith: string[];
  uid: string;
}): Promise<void> {
  const { groupId, tab } = args;
  const batch = writeBatch(db);
  const expenseIds: string[] = [];
  for (const expense of tabExpenses(args.paidPaise, tab.bills)) {
    const ref = doc(expensesCol(groupId));
    expenseIds.push(ref.id);
    batch.set(
      ref,
      {
        ...tabExpenseFields({ tabId: tab.id, tabName: tab.name, expense, settle: args, createdBy: args.uid }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
  }
  batch.update(tabDoc(groupId, tab.id), {
    bills: tab.bills,
    days: deleteField(),
    status: 'settled',
    paidPaise: args.paidPaise,
    expenseIds,
    settle: { paidBy: args.paidBy, splitWith: args.splitWith, paidPaise: args.paidPaise },
    endDate: args.endDate,
    settledAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

/**
 * Undo settling: the server moves every expense the tab wrote to Deleted
 * and opens the tab again, in one transaction (functions/src/reopenTab.ts).
 */
export const reopenTab = httpsCallable<{ groupId: string; tabId: string }, { removed: number }>(functions, 'reopenTab');

/**
 * Change a settled tab's bills without undoing it: the server re-spreads the
 * same paid total and updates the tab's expenses in place, in one
 * transaction (functions/src/updateSettledTab.ts).
 */
export const updateSettledTab = httpsCallable<
  { groupId: string; tabId: string; bills: TabBill[] },
  { updated: number; created: number; removed: number }
>(functions, 'updateSettledTab');

export function useTabs(groupId: string | undefined): { tabs: TabWithId[]; loading: boolean; error: Error | null } {
  const [state, setState] = useState<{ tabs: TabWithId[]; loading: boolean; error: Error | null }>({
    tabs: [],
    loading: true,
    error: null,
  });
  useEffect(() => {
    if (!groupId) return;
    return onSnapshot(
      query(tabsCol(groupId), orderBy('createdAt', 'desc')),
      (snap) =>
        setState({
          tabs: snap.docs.map(tabFromDoc),
          loading: false,
          error: null,
        }),
      (error) => setState({ tabs: [], loading: false, error }),
    );
  }, [groupId]);
  return state;
}
