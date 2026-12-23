/**
 * How long each trip was, from the days money was spent on it: first expense to
 * last. Not from when the group was made or settled, which can be days before
 * and months after.
 */
import { dayNumber } from './insights.js';
import type { MyExpense } from './personal.js';

/** This many days without an expense and the trip was over, or had not begun: a flight booked a month ahead. */
const QUIET_DAYS = 7;
/** Spending that carries on longer than this is a home or a habit, not a trip. */
const LONGEST_TRIP = 45;

/** The person's own word on whether a group was a trip, where the guess was wrong. */
export type TripChoices = Record<string, boolean>;

export interface TripDays {
  groupId: string;
  firstDate: string;
  lastDate: string;
  /** First to last day, inclusive. */
  days: number;
  isTrip: boolean;
}

interface Run {
  first: string;
  last: string;
  days: number;
  count: number;
}

/** Every group with its days, latest first; what was spent well apart from the rest is not counted. */
export function tripDays(expenses: readonly MyExpense[], choices: TripChoices = {}): TripDays[] {
  const byGroup = new Map<string, string[]>();
  for (const { groupId, date } of expenses) {
    if (dayNumber(date) === null) continue;
    const dates = byGroup.get(groupId);
    if (dates) dates.push(date);
    else byGroup.set(groupId, [date]);
  }
  return [...byGroup]
    .map(([groupId, dates]) => {
      const busiest = runs(dates, QUIET_DAYS).reduce((best, run) => (run.count >= best.count ? run : best));
      // Spread out with no main part, there is nothing to call early or late: all of it.
      const main = busiest.count * 2 >= dates.length ? busiest : runs(dates, Infinity)[0]!;
      const looksLikeTrip = main.days > 1 && main.days <= LONGEST_TRIP;
      return { groupId, firstDate: main.first, lastDate: main.last, days: main.days, isTrip: choices[groupId] ?? looksLikeTrip };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.days - a.days);
}

/** The dates cut into stretches wherever nothing was spent for more than `quiet` days. Never empty for a non-empty list. */
function runs(dates: readonly string[], quiet: number): Run[] {
  const found: Run[] = [];
  for (const date of [...dates].sort()) {
    const run = found[found.length - 1];
    const gap = run ? dayNumber(date)! - dayNumber(run.last)! : 0;
    if (!run || gap > quiet) {
      found.push({ first: date, last: date, days: 1, count: 1 });
    } else {
      run.last = date;
      run.days += gap;
      run.count += 1;
    }
  }
  return found;
}

export interface TimeAway {
  /** Trips with at least a day in the period, latest first. */
  trips: TripDays[];
  /** Different days on a trip within the period: two trips on one day are one day. */
  days: number;
  /** Whole length of those trips, on average. 0 without any. */
  averageDays: number;
}

/** `period` is `YYYY`, `YYYY-MM`, or null for all time. */
export function timeAway(all: readonly TripDays[], period: string | null): TimeAway {
  const away = new Set<number>();
  const trips = all.filter((trip) => {
    if (!trip.isTrip) return false;
    const inPeriod = daysWithin(trip, period);
    for (const day of inPeriod) away.add(day);
    return inPeriod.length > 0;
  });
  const total = trips.reduce((sum, trip) => sum + trip.days, 0);
  return { trips, days: away.size, averageDays: trips.length === 0 ? 0 : total / trips.length };
}

/** The trip's days that fall in the period, as day numbers. */
export function daysWithin(trip: TripDays, period: string | null): number[] {
  const first = dayNumber(trip.firstDate)!;
  const all = Array.from({ length: trip.days }, (_, i) => first + i);
  return period === null ? all : all.filter((day) => new Date(day * 86_400_000).toISOString().startsWith(`${period}-`));
}
