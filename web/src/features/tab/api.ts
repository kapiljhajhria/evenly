import { useMemo } from 'react';
import {
  addDoc, deleteDoc, deleteField, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch,
  type QueryDocumentSnapshot, type Timestamp,
} from 'firebase/firestore';
import { localDateString, normalizeTab, tabExpenseFields, tabExpenses, type Expense, type Money, type StoredTab, type Tab, type TabBill, type WithId } from '@app/shared';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../lib/firebase.js';
import { useLive, type Source } from '../../hooks/live.js';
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
  money: Money;
}): Promise<void> {
  const { groupId, tab } = args;
  const batch = writeBatch(db);
  const expenseIds: string[] = [];
  for (const expense of tabExpenses(args.paidPaise, tab.bills, args.money)) {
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

export interface TabsState {
  tabs: TabWithId[];
  loading: boolean;
  error: Error | null;
}

const TABS_LOADING: TabsState = { tabs: [], loading: true, error: null };

export const tabsSource = (groupId: string): Source<TabsState> => ({
  key: `tabs/${groupId}`,
  initial: TABS_LOADING,
  start: (emit) =>
    onSnapshot(
      query(tabsCol(groupId), orderBy('createdAt', 'desc')),
      (snap) => emit({ tabs: snap.docs.map(tabFromDoc), loading: false, error: null }),
      (error) => emit({ tabs: [], loading: false, error }, true),
    ),
});

export function useTabs(groupId: string | undefined): TabsState {
  return useLive(groupId ? tabsSource(groupId) : null, TABS_LOADING);
}

/** The tab an expense came from, for showing it and for locking the expense. */
export interface ExpenseTab {
  id: string;
  name: string;
}

/**
 * Which tab each expense came from: its tabId, or, for tabs settled before
 * expenses carried one, the settled tab with its name settled at exactly the
 * expense's creation time (one batch wrote both). The same matching as the
 * server's tabOfExpense, so the app locks exactly what updateExpense refuses.
 * Gives undefined while the tabs are loading: not yet known, so offer nothing.
 */
export function useExpenseTabs(
  groupId: string | undefined,
): (expense: Pick<Expense<Timestamp>, 'tabId' | 'type' | 'description' | 'createdAt'>) => ExpenseTab | null | undefined {
  const { tabs, loading } = useTabs(groupId);
  return useMemo(() => {
    const byId = new Map(tabs.map((t) => [t.id, t]));
    const bySettle = new Map<string, TabWithId>();
    for (const t of tabs) if (t.settledAt) bySettle.set(`${t.name}\u0000${t.settledAt.toMillis()}`, t);
    return (expense) => {
      if (expense.tabId) return { id: expense.tabId, name: byId.get(expense.tabId)?.name ?? expense.description };
      if (loading) return undefined;
      if (expense.type !== 'expense' || !expense.createdAt) return null;
      const tab = bySettle.get(`${expense.description}\u0000${expense.createdAt.toMillis()}`);
      return tab ? { id: tab.id, name: tab.name } : null;
    };
  }, [tabs, loading]);
}
