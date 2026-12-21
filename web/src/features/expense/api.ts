import type { ExpenseTab } from '../tab/api.js';
import { addDoc, deleteDoc, serverTimestamp, type Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../lib/firebase.js';
import type { Expense, ExpenseLocation, ExpenseType, SettlementPart, SplitType } from '@app/shared';
import {
  assertSplitsValid,
  computeSplits,
  MAX_RECEIPTS,
  isDeleted,
  normalizeCategory,
  normalizeParts,
  partsTotal,
  settlementSplits,
} from '@app/shared';
import { commentDoc, commentsCol, expensesCol } from '../../lib/paths.js';

export interface NewExpenseInput {
  groupId: string;
  description: string;
  note?: string | null;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`, 24-hour. */
  time?: string | null;
  location?: ExpenseLocation | null;
  /** A preset id or custom name; see category.ts in shared. */
  category?: string | null;
  amountPaise: number;
  paidBy: string;
  splitType: SplitType;
  splitInputs: { memberId: string; input: number }[];
  createdBy: string;
  type?: ExpenseType;
  /** Receipts about to upload; see pendingReceipts. */
  receipts?: PendingReceipt[];
  /** "Not sure who paid" — shown in orange until someone confirms it. */
  unconfirmed?: boolean;
}

/** A receipt picked before saving; queueReceipt uploads it with the same id. */
export interface PendingReceipt {
  id: string;
  addedAt: number;
}

/**
 * The new entry's receipts, already marked uploading, so everyone sees them
 * coming the moment it is saved. Only written when there are some, so
 * entries without keep their old shape.
 */
function pendingReceipts(receipts: PendingReceipt[] | undefined) {
  if (!receipts?.length) return {};
  return {
    receipts: Object.fromEntries(
      receipts.slice(0, MAX_RECEIPTS).map(({ id, addedAt }) => [
        id,
        { path: null, status: 'pending', addedAt, updatedAt: serverTimestamp() },
      ]),
    ),
  };
}

export async function addExpense(input: NewExpenseInput): Promise<string> {
  const ref = await addDoc(expensesCol(input.groupId), newExpenseData(input));
  return ref.id;
}

/** The stored document for a new expense. Shared with batch writers such as settling a tab. */
export function newExpenseData(input: NewExpenseInput) {
  const splits = computeSplits(input.amountPaise, input.splitType, input.splitInputs);
  assertSplitsValid(input.amountPaise, splits);
  const category = normalizeCategory(input.category);

  return {
    type: input.type ?? 'expense',
    description: input.description.trim(),
    note: input.note?.trim() || null,
    date: input.date,
    time: input.time || null,
    location: input.location ?? null,
    amountPaise: input.amountPaise,
    paidBy: input.paidBy,
    createdBy: input.createdBy,
    splitType: input.splitType,
    splits,
    receiptStatus: 'none',
    receiptPath: null,
    ...pendingReceipts(input.receipts),
    // Only written when picked, so uncategorized expenses keep their old shape.
    ...(category ? { category } : {}),
    // Only written when set, so confirmed expenses keep their old shape.
    ...(input.unconfirmed ? { unconfirmed: true } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

/**
 * A settlement is just an expense with one split line pointing at the receiver.
 * `parts` records a payment made in several transfers; the amount must be
 * their sum, and the balances only ever see the amount.
 */
export async function addSettlement(args: {
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  parts?: SettlementPart[] | null;
  date: string;
  time?: string | null;
  createdBy: string;
  note?: string;
  receipts?: PendingReceipt[];
  /** Recorded by someone other than the receiver: they get a "Got it" to confirm it arrived. */
  unconfirmed?: boolean;
}): Promise<string> {
  const splits = settlementSplits(args.toMemberId, args.amountPaise);
  const parts = normalizeParts(args.parts);
  if (parts && partsTotal(parts) !== args.amountPaise) {
    throw new Error('The transfers do not add up to the amount.');
  }
  const ref = await addDoc(expensesCol(args.groupId), {
    type: 'settlement',
    description: args.note?.trim() || 'Settled up',
    note: null,
    date: args.date,
    time: args.time || null,
    location: null,
    amountPaise: args.amountPaise,
    paidBy: args.fromMemberId,
    createdBy: args.createdBy,
    splitType: 'amount',
    splits,
    // Only written when there is one, so plain payments keep their old shape.
    ...(parts ? { parts } : {}),
    ...(args.unconfirmed ? { unconfirmed: true } : {}),
    receiptStatus: 'none',
    receiptPath: null,
    ...pendingReceipts(args.receipts),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export interface UpdateExpenseChanges {
  description?: string;
  note?: string | null;
  date?: string;
  time?: string | null;
  location?: ExpenseLocation | null;
  /** null removes it. Expenses only. */
  category?: string | null;
  amountPaise?: number;
  paidBy?: string;
  splitType?: SplitType;
  splitInputs?: { memberId: string; input: number }[];
  /** Settlements only. null removes the breakdown. */
  parts?: SettlementPart[] | null;
  /** The recorder may send this alone; anything else needs the owner. */
  unconfirmed?: boolean;
  /** Soft delete / restore — on its own. Payer or group creator. */
  deleted?: boolean;
}

/**
 * Edits go through a callable so the edit and its history snapshot land in one
 * transaction — rules cannot require that two documents are written together,
 * so a client-side edit could skip the history entry. Splits are recomputed
 * server-side from the raw inputs using the same shared code this form previews
 * with. Direct client updates are locked to the receipt fields.
 */
export const updateExpense = httpsCallable<
  { groupId: string; expenseId: string; changes: UpdateExpenseChanges },
  { changed: string[] }
>(functions, 'updateExpense');

/** Follows a short map share link (maps.app.goo.gl/…) server-side; see followMapRedirects. */
export const resolveMapLink = httpsCallable<{ url: string }, { url: string }>(functions, 'resolveMapLink');

/**
 * Soft delete: the expense leaves the balances and the main list but stays
 * stored, shown on the Deleted page with who deleted it and when, and can be
 * restored. Through updateExpense so it lands in the edit history; rules
 * refuse a hard delete from any client.
 */
export async function deleteExpense(groupId: string, expenseId: string): Promise<void> {
  await updateExpense({ groupId, expenseId, changes: { deleted: true } });
}

export async function restoreExpense(groupId: string, expenseId: string): Promise<void> {
  await updateExpense({ groupId, expenseId, changes: { deleted: false } });
}

/**
 * Who may edit or delete this expense, mirroring firestore.rules so the UI
 * never offers a button the server will reject.
 */
export function expensePermissions(args: {
  expense: Expense<Timestamp>;
  payerUid: string | null | undefined;
  /** For a payment: who received it. They may confirm it arrived. */
  receiverUid?: string | null;
  uid: string | undefined;
  groupCreatedBy: string;
  groupActive: boolean;
  /** The tab it came from (useExpenseTabs); undefined while that is still loading. */
  tab: ExpenseTab | null | undefined;
}): {
  canEdit: boolean;
  canCategorize: boolean;
  canDelete: boolean;
  canManageReceipt: boolean;
  canConfirm: boolean;
  canRestore: boolean;
} {
  const { expense, payerUid, receiverUid, uid, groupCreatedBy, groupActive } = args;
  if (!groupActive || !uid) {
    return {
      canEdit: false,
      canCategorize: false,
      canDelete: false,
      canManageReceipt: false,
      canConfirm: false,
      canRestore: false,
    };
  }
  const owns = payerUid === uid || ((payerUid ?? null) === null && expense.createdBy === uid);
  // A tab's expense changes only through its tab (updateExpense refuses it): no edit, delete,
  // restore or category here, nor while it is unknown yet. A receipt can still be attached; it moves no money.
  if (args.tab !== null) {
    return {
      canEdit: false,
      canCategorize: false,
      canDelete: false,
      canManageReceipt: owns || expense.createdBy === uid,
      canConfirm: false,
      canRestore: false,
    };
  }
  return {
    // Mirrors updateExpense: the payer, or the group creator.
    canEdit: owns || groupCreatedBy === uid,
    // The category moves no money, so anyone in the group may set it.
    canCategorize: expense.type === 'expense' && !isDeleted(expense),
    canDelete: owns || groupCreatedBy === uid,
    // The recorder too: they are usually the one holding the paper receipt,
    // even when the expense was paid by someone else. Payments too: a UPI
    // screenshot is the proof.
    canManageReceipt: owns || expense.createdBy === uid,
    // Mirrors updateExpense: the payer, whoever recorded it — or, for a
    // payment, the person it was paid to ("Got it").
    canConfirm: owns || expense.createdBy === uid || (receiverUid != null && receiverUid === uid),
    // Restore mirrors delete: the payer, or the group creator.
    canRestore: owns || groupCreatedBy === uid,
  };
}

export async function confirmExpense(groupId: string, expenseId: string, confirmed: boolean): Promise<void> {
  await updateExpense({ groupId, expenseId, changes: { unconfirmed: !confirmed } });
}

export async function addComment(groupId: string, expenseId: string, uid: string, text: string): Promise<void> {
  await addDoc(commentsCol(groupId), { expenseId, uid, text: text.trim(), createdAt: serverTimestamp() });
}

export async function deleteComment(groupId: string, commentId: string): Promise<void> {
  await deleteDoc(commentDoc(groupId, commentId));
}
