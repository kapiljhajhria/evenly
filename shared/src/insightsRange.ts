/**
 * Narrowing Insights to a stretch of time: the expenses in order, and the
 * ones between two of them.
 *
 * The steps are the spending expenses themselves (no payments, nothing
 * deleted) in the order they happened, so a range can split a single day —
 * the hotel paid in one town in the morning, dinner in the next town that
 * evening.
 *
 * Order within a date: by `time` when the expense has one. Without one, the
 * expense sits at the moment it was recorded if that was on the same date
 * (it was most likely added on the spot), else at the start of its date.
 * Ties fall back to when it was recorded, then to its id, so the order is
 * total and stable.
 */
import { isDeleted, isValidTime } from './expense.js';

export interface RangeExpense {
  id: string;
  type: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`, optional. */
  time?: string | null;
  /** Firestore Timestamp, a Date, or millis; absent while a write is pending. */
  createdAt?: { toMillis(): number } | Date | number | null;
  deletedAt?: unknown;
}

/** The sort key of an expense: date, then minute of the day, then when it was recorded, then id. */
export interface RangeKey {
  date: string;
  /** Minutes since midnight; -1 for "sometime that day, order unknown". */
  minute: number;
  createdMs: number;
  id: string;
}

/** An inclusive selection, by the ids of the first and last expense in it. */
export interface InsightRange {
  fromId: string;
  toId: string;
}

function millisOf(value: RangeExpense['createdAt']): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function minuteOf(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

/**
 * The minute of the day an expense happened at, or null when unknown: its
 * `time`, else the local time it was recorded, if recorded on its own date.
 */
export function effectiveMinute(expense: Pick<RangeExpense, 'date' | 'time' | 'createdAt'>): number | null {
  if (isValidTime(expense.time)) return minuteOf(expense.time);
  const ms = millisOf(expense.createdAt);
  if (ms === null) return null;
  const at = new Date(ms);
  const localDate = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`;
  return localDate === expense.date ? at.getHours() * 60 + at.getMinutes() : null;
}

export function rangeKey(expense: RangeExpense): RangeKey {
  return {
    date: expense.date,
    minute: effectiveMinute(expense) ?? -1,
    // Not yet recorded (pending write): it is the newest.
    createdMs: millisOf(expense.createdAt) ?? Number.MAX_SAFE_INTEGER,
    id: expense.id,
  };
}

export function compareKeys(a: RangeKey, b: RangeKey): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.minute !== b.minute) return a.minute - b.minute;
  if (a.createdMs !== b.createdMs) return a.createdMs - b.createdMs;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function compareChronological(a: RangeExpense, b: RangeExpense): number {
  return compareKeys(rangeKey(a), rangeKey(b));
}

/** The slider's stops: every expense that counts as spending, oldest first. */
export function rangeSteps<T extends RangeExpense>(expenses: readonly T[]): T[] {
  return expenses
    .filter((e) => e.type === 'expense' && !isDeleted(e))
    .map((e) => ({ e, key: rangeKey(e) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map(({ e }) => e);
}

/**
 * The selection as step indices, `[from, to]` inclusive. No range, or ids
 * that no longer exist (deleted meanwhile), fall back to the ends.
 */
export function rangeIndices(steps: readonly RangeExpense[], range: InsightRange | null): [number, number] {
  const last = Math.max(0, steps.length - 1);
  if (!range) return [0, last];
  const from = steps.findIndex((s) => s.id === range.fromId);
  const to = steps.findIndex((s) => s.id === range.toId);
  const lo = from === -1 ? 0 : from;
  const hi = to === -1 ? last : to;
  return lo <= hi ? [lo, hi] : [hi, lo];
}

/** True when the selection covers every step — the page shows everything. */
export function isWholeRange(steps: readonly RangeExpense[], range: InsightRange | null): boolean {
  const [lo, hi] = rangeIndices(steps, range);
  return lo === 0 && hi === Math.max(0, steps.length - 1);
}

/**
 * Every entry between the two boundary expenses, inclusive — payments and
 * deleted entries too, by the same order, so the page's own rules still
 * decide what counts. A whole range returns the list unchanged.
 */
export function filterToRange<T extends RangeExpense>(
  expenses: readonly T[],
  steps: readonly RangeExpense[],
  range: InsightRange | null,
): readonly T[] {
  if (steps.length === 0 || isWholeRange(steps, range)) return expenses;
  const [lo, hi] = rangeIndices(steps, range);
  const start = rangeKey(steps[lo]!);
  const end = rangeKey(steps[hi]!);
  return expenses.filter((e) => {
    const key = rangeKey(e);
    return compareKeys(key, start) >= 0 && compareKeys(key, end) <= 0;
  });
}

/** A moment typed by hand: a date and, optionally, a time. */
export interface RangeBound {
  date: string;
  time?: string | null;
}

/**
 * The first step at or after a moment. A date alone means the start of that
 * day. -1 when every step is earlier.
 */
export function stepAtOrAfter(steps: readonly RangeExpense[], bound: RangeBound): number {
  const minute = isValidTime(bound.time) ? minuteOf(bound.time) : -Infinity;
  const index = steps.findIndex((s) => {
    if (s.date !== bound.date) return s.date > bound.date;
    return (effectiveMinute(s) ?? -1) >= minute;
  });
  return index;
}

/**
 * The last step at or before a moment. A date alone means the end of that
 * day. -1 when every step is later.
 */
export function stepAtOrBefore(steps: readonly RangeExpense[], bound: RangeBound): number {
  const minute = isValidTime(bound.time) ? minuteOf(bound.time) : Infinity;
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const s = steps[i]!;
    if (s.date !== bound.date ? s.date < bound.date : (effectiveMinute(s) ?? -1) <= minute) return i;
  }
  return -1;
}
