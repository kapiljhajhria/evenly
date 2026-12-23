/**
 * One person's spending across all their groups. Every group knows them by a
 * different member id, so their expenses are first rewritten to a single one,
 * ME; computeInsights and computePlaces then work on the lot, unchanged.
 */
import { computeInsights, type CategorySpend } from './insights.js';
import { isDeleted } from './expense.js';
import { computePlaces, distanceMetres, journeyStops, type JourneyStop, type PlaceExpense } from './places.js';

export const ME = 'me';
const SOMEONE_ELSE = 'other';

export interface MyExpense extends PlaceExpense {
  groupId: string;
}

/** Expenses the person had a share in or paid for. Payments and deleted ones are left out. */
export function myExpenses(groupId: string, memberId: string, expenses: readonly PlaceExpense[]): MyExpense[] {
  const mine: MyExpense[] = [];
  for (const expense of expenses) {
    if (expense.type !== 'expense' || isDeleted(expense)) continue;
    const owedPaise = expense.splits.reduce((sum, s) => (s.memberId === memberId ? sum + s.owedPaise : sum), 0);
    const paid = expense.paidBy === memberId;
    if (owedPaise <= 0 && !paid) continue;
    mine.push({
      ...expense,
      groupId,
      paidBy: paid ? ME : SOMEONE_ELSE,
      splits: [{ memberId: ME, owedPaise }],
    });
  }
  return mine;
}

export const myShare = (expense: MyExpense): number => expense.splits[0]?.owedPaise ?? 0;

export interface MonthSpend {
  /** `YYYY-MM`. */
  month: string;
  paise: number;
}

const nextMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/**
 * Spending month by month with no gaps: all twelve of `year`, or, with no
 * year, from the first month with spending to the last one or this one.
 */
export function monthlySpending(expenses: readonly MyExpense[], year: string | null, today: string): MonthSpend[] {
  const totals = new Map<string, number>();
  for (const expense of expenses) {
    const share = myShare(expense);
    if (share <= 0 || (year !== null && !expense.date.startsWith(`${year}-`))) continue;
    const month = expense.date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + share);
  }
  const used = [...totals.keys()].sort();
  if (used.length === 0) return [];
  const thisMonth = today.slice(0, 7);
  const last = used[used.length - 1]!;
  const from = year ? `${year}-01` : used[0]!;
  const to = year ? `${year}-12` : last > thisMonth ? last : thisMonth;
  const months: MonthSpend[] = [];
  for (let month = from; month <= to; month = nextMonth(month)) months.push({ month, paise: totals.get(month) ?? 0 });
  return months;
}

/** Over the months from the first with spending; months still to come do not pull it down. */
export function monthlyAverage(months: readonly MonthSpend[], today: string): number {
  const first = months.findIndex((m) => m.paise > 0);
  if (first === -1) return 0;
  const thisMonth = today.slice(0, 7);
  const counted = months.slice(first).filter((m) => m.month <= thisMonth || m.paise > 0);
  return Math.round(counted.reduce((sum, m) => sum + m.paise, 0) / counted.length);
}

export interface TripStats {
  groupId: string;
  /** The person's share. */
  paise: number;
  paidPaise: number;
  count: number;
  firstDate: string;
  lastDate: string;
  /** First to last day, inclusive. */
  spanDays: number;
  categories: CategorySpend[];
  /** Separate mapped places. */
  places: number;
  /** Straight lines between stops, so never more than was really travelled. 0 when unknown. */
  metres: number;
}

export function journeyMetres(stops: readonly JourneyStop[]): number {
  return stops.reduce((sum, stop, i) => (i === 0 ? 0 : sum + distanceMetres(stops[i - 1]!, stop)), 0);
}

/** Each group the person spent something in, latest first. */
export function tripStats(expenses: readonly MyExpense[]): TripStats[] {
  const byGroup = new Map<string, MyExpense[]>();
  for (const expense of expenses) {
    const list = byGroup.get(expense.groupId);
    if (list) list.push(expense);
    else byGroup.set(expense.groupId, [expense]);
  }
  const trips: TripStats[] = [];
  for (const [groupId, list] of byGroup) {
    const insights = computeInsights(list, [ME], { memberId: ME });
    if (insights.firstDate === null || insights.lastDate === null) continue;
    const places = computePlaces(list, { memberId: ME });
    trips.push({
      groupId,
      paise: insights.totalPaise,
      paidPaise: insights.paidPaise,
      count: insights.count,
      firstDate: insights.firstDate,
      lastDate: insights.lastDate,
      spanDays: insights.spanDays,
      categories: insights.categories,
      places: places.places.length,
      metres: journeyMetres(journeyStops(places.days)),
    });
  }
  return trips.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.paise - a.paise);
}
