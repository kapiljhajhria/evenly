import { useCallback, useEffect, useRef, useState } from 'react';
import { limit, onSnapshot, orderBy, query, where, type QuerySnapshot, type Timestamp } from 'firebase/firestore';
import type { Expense, ExpenseComment, ExpenseHistoryEntry, WithId } from '@app/shared';
import { isDeleted } from '@app/shared';
import { commentsCol, expenseDoc, expensesCol, historyCol } from '../lib/paths.js';
import { useLive, type Source } from './live.js';

export const PAGE_SIZE = 25;

type StoredExpense = WithId<Expense<Timestamp>>;

interface ExpensesPage {
  expenses: StoredExpense[];
  loading: boolean;
  error: Error | null;
  hasMore: boolean;
}

export interface ExpensesState extends ExpensesPage {
  loadMore: () => void;
}

const LOADING: ExpensesPage = { expenses: [], loading: true, error: null, hasMore: false };
const NOTHING: ExpensesPage = { ...LOADING, loading: false };
const NO_EXPENSES: StoredExpense[] = [];

const fromSnap = (snap: QuerySnapshot): StoredExpense[] =>
  snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Expense<Timestamp>) }));

export const expensesSource = (groupId: string, pageLimit = PAGE_SIZE): Source<ExpensesPage> => ({
  key: `expenses/${groupId}/${pageLimit}`,
  initial: LOADING,
  start: (emit) =>
    onSnapshot(
      query(expensesCol(groupId), orderBy('date', 'desc'), orderBy('createdAt', 'desc'), limit(pageLimit)),
      (snap) => emit({ expenses: fromSnap(snap), loading: false, error: null, hasMore: snap.size === pageLimit }),
      (error) => emit({ expenses: [], loading: false, error, hasMore: false }, true),
    ),
});

/**
 * Live, paginated expense feed. The window grows by PAGE_SIZE rather than
 * chaining startAfter cursors so the subscription stays a single listener.
 */
export function useExpenses(groupId: string | undefined): ExpensesState {
  const [pageLimit, setPageLimit] = useState(PAGE_SIZE);
  useEffect(() => setPageLimit(PAGE_SIZE), [groupId]);

  const page = useLive(groupId ? expensesSource(groupId, pageLimit) : null, NOTHING);
  // "Load more" is a new listener: keep the shorter list up until it answers.
  const last = useRef<{ groupId: string | undefined; page: ExpensesPage } | null>(null);
  useEffect(() => {
    if (!page.loading) last.current = { groupId, page };
  }, [groupId, page]);
  const shown = page.loading && last.current?.groupId === groupId ? last.current!.page : page;

  const loadMore = useCallback(() => setPageLimit((n) => n + PAGE_SIZE), []);

  return { ...shown, loadMore };
}

export interface AllExpensesState {
  expenses: StoredExpense[];
  loading: boolean;
  error: Error | null;
}

export const allExpensesSource = (groupId: string): Source<AllExpensesState> => ({
  key: `expenses/${groupId}/all`,
  initial: LOADING,
  start: (emit) =>
    onSnapshot(
      query(expensesCol(groupId), orderBy('date', 'desc'), orderBy('createdAt', 'desc')),
      (snap) => emit({ expenses: fromSnap(snap), loading: false, error: null }),
      (error) => emit({ expenses: [], loading: false, error }, true),
    ),
});

/**
 * Every expense in the group, live, unpaginated — totals need all of them.
 * Friend-group volumes keep it cheap; pass undefined to switch it off.
 */
export function useAllExpenses(groupId: string | undefined): AllExpensesState {
  return useLive(groupId ? allExpensesSource(groupId) : null, NOTHING);
}

export interface ExpenseState {
  expense: StoredExpense | null;
  loading: boolean;
  error: Error | null;
}

const EXPENSE_LOADING: ExpenseState = { expense: null, loading: true, error: null };
const NO_EXPENSE: ExpenseState = { ...EXPENSE_LOADING, loading: false };

export const expenseSource = (groupId: string, expenseId: string): Source<ExpenseState> => ({
  key: `expense/${groupId}/${expenseId}`,
  initial: EXPENSE_LOADING,
  start: (emit) =>
    onSnapshot(
      expenseDoc(groupId, expenseId),
      (snap) =>
        emit({
          expense: snap.exists() ? { id: snap.id, ...(snap.data() as Expense<Timestamp>) } : null,
          loading: false,
          error: null,
        }),
      (error) => emit({ expense: null, loading: false, error }, true),
    ),
});

/** Live single expense — the edit form follows it rather than snapshotting. */
export function useExpense(groupId: string | undefined, expenseId: string | undefined): ExpenseState {
  return useLive(groupId && expenseId ? expenseSource(groupId, expenseId) : null, NO_EXPENSE);
}

export interface HistoryState {
  entries: WithId<ExpenseHistoryEntry<Timestamp>>[];
  loading: boolean;
}

const HISTORY_LOADING: HistoryState = { entries: [], loading: true };
const NO_HISTORY: HistoryState = { entries: [], loading: false };

export const historySource = (groupId: string, expenseId: string): Source<HistoryState> => ({
  key: `history/${groupId}/${expenseId}`,
  initial: HISTORY_LOADING,
  start: (emit) =>
    onSnapshot(
      query(historyCol(groupId, expenseId), orderBy('editedAt', 'desc')),
      (snap) =>
        emit({
          entries: snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as ExpenseHistoryEntry<Timestamp>) })),
          loading: false,
        }),
      () => emit(NO_HISTORY, true),
    ),
});

/** Edit history, newest first. Readable by any member — that is the point. */
export function useExpenseHistory(groupId: string | undefined, expenseId: string | undefined): HistoryState {
  return useLive(groupId && expenseId ? historySource(groupId, expenseId) : null, NO_HISTORY);
}

export const unconfirmedSource = (groupId: string): Source<StoredExpense[]> => ({
  key: `unconfirmed/${groupId}`,
  initial: NO_EXPENSES,
  start: (emit) =>
    onSnapshot(
      query(expensesCol(groupId), where('unconfirmed', '==', true)),
      // A deleted guess no longer needs anyone to confirm it.
      (snap) => emit(fromSnap(snap).filter((expense) => !isDeleted(expense))),
      () => emit(NO_EXPENSES, true),
    ),
});

/**
 * Every expense still marked "not confirmed", across the whole group — not
 * just the loaded page of the list, so the banner count is always true.
 * Equality on one field: Firestore's automatic index covers it.
 */
export function useUnconfirmedExpenses(groupId: string | undefined): StoredExpense[] {
  return useLive(groupId ? unconfirmedSource(groupId) : null, NO_EXPENSES);
}

const deletedSource = (groupId: string): Source<StoredExpense[]> => ({
  key: `deleted/${groupId}`,
  initial: NO_EXPENSES,
  start: (emit) =>
    onSnapshot(
      query(expensesCol(groupId), where('deletedAt', '!=', null)),
      (snap) =>
        emit(fromSnap(snap).sort((a, b) => (b.deletedAt?.toMillis() ?? 0) - (a.deletedAt?.toMillis() ?? 0))),
      () => emit(NO_EXPENSES, true),
    ),
});

/**
 * Every soft-deleted expense in the group, most recently deleted first.
 * `!= null` matches only documents that HAVE the field set, so the many
 * expenses that were never deleted (and have no field at all) are skipped
 * without any backfill.
 */
export function useDeletedExpenses(groupId: string | undefined): StoredExpense[] {
  return useLive(groupId ? deletedSource(groupId) : null, NO_EXPENSES);
}

export type CommentsByExpense = Record<string, WithId<ExpenseComment<Timestamp>>[]>;

const NO_COMMENTS: CommentsByExpense = {};

export const commentsSource = (groupId: string): Source<CommentsByExpense> => ({
  key: `comments/${groupId}`,
  initial: NO_COMMENTS,
  start: (emit) =>
    onSnapshot(
      // Pending local writes carry a null createdAt until the server stamps
      // them; estimate keeps a just-posted comment in place at the bottom.
      query(commentsCol(groupId), orderBy('createdAt', 'asc')),
      (snap) => {
        const next: CommentsByExpense = {};
        for (const doc of snap.docs) {
          const comment = { id: doc.id, ...(doc.data({ serverTimestamps: 'estimate' }) as ExpenseComment<Timestamp>) };
          (next[comment.expenseId] ??= []).push(comment);
        }
        emit(next);
      },
      () => emit(NO_COMMENTS, true),
    ),
});

/**
 * All of a group's comments in one listener, grouped by expense, oldest
 * first. One subscription for the whole list is the reason comments are
 * stored flat. Friend-group volumes make reading them all cheap.
 */
export function useComments(groupId: string | undefined): CommentsByExpense {
  return useLive(groupId ? commentsSource(groupId) : null, NO_COMMENTS);
}
