/**
 * How much Evenly is used, for its admin: counts only. Nothing here names a
 * person or a group, or says what anyone spent.
 */

/** What is kept per person: which days they opened the app, and roughly where. */
export interface Visits {
  /** ISO 3166 code from the time zone; null when it names no country. */
  country: string | null;
  /** `YYYY-MM-DD`, oldest first, at most VISIT_DAYS back. */
  days: string[];
}

export interface UsageStats {
  atMs: number;
  users: { total: number; last30: number };
  groups: { active: number; closed: number; deleted: number; last30: number };
  /** Deleted ones included: they were still added. */
  expenses: { total: number; last30: number };
  payments: { total: number };
  visits: VisitSummary;
  /** Oldest first; each is seven days, the last one ending now. */
  weeks: { startMs: number; users: number; groups: number; entries: number }[];
}

export interface VisitSummary {
  /** People who opened the app in the last 1, 7 and 30 days. */
  today: number;
  week: number;
  month: number;
  /** The last 30 days, oldest first. */
  daily: { day: string; people: number }[];
  /** People of the last 30 days, by on how many of those days they came. */
  frequency: { from: number; to: number; people: number }[];
  /** Everyone seen in the last VISIT_DAYS days. Most people first, unknown last. */
  countries: { country: string | null; people: number }[];
}

export const VISIT_DAYS = 90;
export const USAGE_WEEKS = 12;
const MONTH = 30;
const FREQUENCY = [[1, 1], [2, 4], [5, 9], [10, MONTH]] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

/** Days begin at midnight in India for everyone, so that a day is the same day in every count. */
export const usageDay = (ms: number): string => new Date(ms + IST_MS).toISOString().slice(0, 10);

/** The day `back` days before now; 0 is today. */
const daysAgo = (nowMs: number, back: number): string => usageDay(nowMs - back * DAY_MS);

/** Null when there is nothing new to store. */
export function addVisit(before: Visits | null, country: string | null, nowMs: number): Visits | null {
  const today = usageDay(nowMs);
  const seen = before?.days ?? [];
  if (before && seen.includes(today) && before.country === country) return null;
  const oldest = daysAgo(nowMs, VISIT_DAYS - 1);
  return { country, days: [...new Set([...seen, today])].filter((day) => day >= oldest).sort() };
}

export function summarizeVisits(people: readonly Visits[], nowMs: number): VisitSummary {
  const within = (days: number) => {
    const oldest = daysAgo(nowMs, days - 1);
    return people.map((p) => p.days.filter((day) => day >= oldest).length).filter((n) => n > 0);
  };
  const month = within(MONTH);

  const perDay = new Map<string, number>();
  for (const p of people) for (const day of p.days) perDay.set(day, (perDay.get(day) ?? 0) + 1);

  const oldest = daysAgo(nowMs, VISIT_DAYS - 1);
  const perCountry = new Map<string | null, number>();
  for (const p of people) {
    if (p.days.some((day) => day >= oldest)) perCountry.set(p.country, (perCountry.get(p.country) ?? 0) + 1);
  }

  return {
    today: within(1).length,
    week: within(7).length,
    month: month.length,
    daily: Array.from({ length: MONTH }, (_, i) => {
      const day = daysAgo(nowMs, MONTH - 1 - i);
      return { day, people: perDay.get(day) ?? 0 };
    }),
    frequency: FREQUENCY.map(([from, to]) => ({ from, to, people: month.filter((n) => n >= from && n <= to).length })),
    countries: [...perCountry]
      .map(([country, count]) => ({ country, people: count }))
      .sort((a, b) => Number(a.country === null) - Number(b.country === null) || b.people - a.people),
  };
}
