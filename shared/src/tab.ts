/**
 * A tab: a running bill (a dorm restaurant, a bar) paid once at the end.
 * Days are logged as you go, each optionally priced. Settling spreads what
 * you actually paid over the days and turns each day into a normal expense.
 */
import { formatPaise, isInt } from './money.js';
import type { Paise, TimestampLike, Uid } from './types.js';

export const MAX_TAB_DAYS = 62;
export const MAX_TAB_NAME_LENGTH = 60;
/** Each day's items become that day's expense note, so the note's cap. */
export const MAX_TAB_ITEMS_LENGTH = 500;

export interface TabDay {
  /** `YYYY-MM-DD`, unique within a tab. */
  date: string;
  /** What was ordered, free text. */
  items: string;
  /** That day's bill, if known. null = share of what is left at settle time. */
  pricePaise: Paise | null;
}

export interface Tab<TS = TimestampLike> {
  name: string;
  createdBy: Uid;
  status: 'open' | 'settled';
  /** Sorted by date ascending. */
  days: TabDay[];
  /** What was paid at checkout; null while open. */
  paidPaise: Paise | null;
  createdAt: TS;
  updatedAt: TS;
  settledAt: TS | null;
}

export class TabError extends Error {
  override name = 'TabError';
}

/** Add a day, or replace the one with the same date. Keeps date order. */
export function upsertTabDay(days: readonly TabDay[], day: TabDay): TabDay[] {
  return [...days.filter((d) => d.date !== day.date), day].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Each day's share of `totalPaise`, in the same order as `days`. Priced days
 * keep their price; the rest is shared equally by the unpriced days, leftover
 * paise one each to the earliest. Always sums exactly to `totalPaise`.
 */
export function spreadTab(totalPaise: Paise, days: readonly Pick<TabDay, 'pricePaise'>[]): Paise[] {
  if (!isInt(totalPaise) || totalPaise <= 0) throw new TabError('Enter what you paid.');
  if (days.length === 0) throw new TabError('Add at least one day first.');
  if (days.some((d) => d.pricePaise !== null && (!isInt(d.pricePaise) || d.pricePaise <= 0))) {
    throw new TabError('A day has a price that is not a positive amount.');
  }

  const priced = days.reduce((sum, d) => sum + (d.pricePaise ?? 0), 0);
  const unpriced = days.filter((d) => d.pricePaise === null).length;
  const rest = totalPaise - priced;

  if (rest < 0) {
    throw new TabError(
      `The days you priced add up to ${formatPaise(priced)}, more than the ${formatPaise(totalPaise)} you paid.`,
    );
  }
  if (unpriced === 0) {
    if (rest === 0) return days.map((d) => d.pricePaise!);
    throw new TabError(
      `Every day is priced and they add up to ${formatPaise(priced)}, but you paid ${formatPaise(totalPaise)}. ` +
        `Clear one day's price so the difference has a day to go to.`,
    );
  }
  if (rest < unpriced) {
    throw new TabError(`Only ${formatPaise(rest)} is left for ${unpriced} days without a price.`);
  }

  const share = Math.floor(rest / unpriced);
  let leftover = rest - share * unpriced;
  return days.map((d) => {
    if (d.pricePaise !== null) return d.pricePaise;
    if (leftover === 0) return share;
    leftover -= 1;
    return share + 1;
  });
}
