import { useEffect, useState } from 'react';
import {
  addDoc, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch, type Timestamp,
} from 'firebase/firestore';
import { spreadTab, type Tab, type TabDay, type WithId } from '@app/shared';
import { db } from '../../lib/firebase.js';
import { expensesCol, tabDoc, tabsCol } from '../../lib/paths.js';
import { newExpenseData } from '../expense/api.js';

export type TabWithId = WithId<Tab<Timestamp>>;

export async function createTab(groupId: string, name: string, uid: string): Promise<string> {
  const ref = await addDoc(tabsCol(groupId), {
    name: name.trim(),
    createdBy: uid,
    status: 'open',
    days: [],
    paidPaise: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    settledAt: null,
  });
  return ref.id;
}

export async function saveTabDays(groupId: string, tabId: string, days: TabDay[]): Promise<void> {
  await updateDoc(tabDoc(groupId, tabId), { days, updatedAt: serverTimestamp() });
}

/** Only an open tab, by whoever opened it. Settled tabs stay as the record. */
export async function deleteTab(groupId: string, tabId: string): Promise<void> {
  await deleteDoc(tabDoc(groupId, tabId));
}

/**
 * One expense per day, dated that day, plus the tab marked settled — all in
 * one batch, so a failure never leaves half the days recorded.
 */
export async function settleTab(args: {
  groupId: string;
  tab: TabWithId;
  paidPaise: number;
  paidBy: string;
  splitWith: string[];
  uid: string;
}): Promise<void> {
  const { groupId, tab } = args;
  const amounts = spreadTab(args.paidPaise, tab.days);
  const batch = writeBatch(db);
  tab.days.forEach((day, i) => {
    batch.set(
      doc(expensesCol(groupId)),
      newExpenseData({
        groupId,
        description: tab.name,
        note: day.items,
        date: day.date,
        category: 'food',
        amountPaise: amounts[i]!,
        paidBy: args.paidBy,
        splitType: 'equal',
        splitInputs: args.splitWith.map((memberId) => ({ memberId, input: 1 })),
        createdBy: args.uid,
      }),
    );
  });
  batch.update(tabDoc(groupId, tab.id), {
    status: 'settled',
    paidPaise: args.paidPaise,
    settledAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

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
          tabs: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Tab<Timestamp>) })),
          loading: false,
          error: null,
        }),
      (error) => setState({ tabs: [], loading: false, error }),
    );
  }, [groupId]);
  return state;
}
