import { describe, expect, it } from 'vitest';
import { computeInsights } from './insights.js';
import { ME, monthlyAverage, monthlySpending, myExpenses, tripStats, type MyExpense } from './personal.js';
import type { PlaceExpense } from './places.js';

const spend = (over: Partial<PlaceExpense> = {}): PlaceExpense => ({
  type: 'expense',
  amountPaise: 40_000,
  paidBy: 'a',
  date: '2026-03-10',
  category: 'food',
  splits: [
    { memberId: 'a', owedPaise: 10_000 },
    { memberId: 'b', owedPaise: 30_000 },
  ],
  ...over,
});
const mine = (date: string, paise: number, over: Partial<MyExpense> = {}): MyExpense => ({
  ...spend({ date, splits: [{ memberId: ME, owedPaise: paise }] }),
  groupId: 'g',
  ...over,
});

describe('myExpenses', () => {
  it('adds up shares across groups that know the person by different ids', () => {
    const all = [...myExpenses('g1', 'a', [spend()]), ...myExpenses('g2', 'b', [spend()])];
    const insights = computeInsights(all, [ME], { memberId: ME });
    expect(insights.totalPaise).toBe(40_000);
    // Paid for the first only.
    expect(insights.paidPaise).toBe(40_000);
    expect(insights.count).toBe(2);
  });

  it('leaves out payments, deleted expenses and ones they had no part in', () => {
    expect(
      myExpenses('g', 'a', [spend({ type: 'settlement' }), spend({ deletedAt: { toMillis: () => 1 } }), spend({ paidBy: 'b', splits: [{ memberId: 'b', owedPaise: 1 }] })]),
    ).toEqual([]);
  });

  it('keeps something paid entirely for others as paid, not spent', () => {
    const all = myExpenses('g', 'a', [spend({ splits: [{ memberId: 'b', owedPaise: 40_000 }] })]);
    expect(computeInsights(all, [ME], { memberId: ME })).toMatchObject({ totalPaise: 0, count: 0, paidPaise: 40_000 });
  });
});

describe('monthlySpending', () => {
  const list = [mine('2025-11-02', 100), mine('2026-02-01', 200), mine('2026-02-28', 300)];

  it('has all twelve months of a year', () => {
    const months = monthlySpending(list, '2026', '2026-04-15');
    expect(months).toHaveLength(12);
    expect(months[1]).toEqual({ month: '2026-02', paise: 500 });
  });

  it('runs from the first month to this one, across a new year, with quiet months at 0', () => {
    expect(monthlySpending(list, null, '2026-03-15').map((m) => [m.month, m.paise])).toEqual([
      ['2025-11', 100], ['2025-12', 0], ['2026-01', 0], ['2026-02', 500], ['2026-03', 0],
    ]);
  });

  it('averages from the first month with spending to now, not to December', () => {
    expect(monthlyAverage(monthlySpending(list, '2026', '2026-03-15'), '2026-03-15')).toBe(250);
    expect(monthlyAverage([], '2026-03-15')).toBe(0);
  });
});

describe('tripStats', () => {
  it('reports each group on its own, latest first', () => {
    const trips = tripStats([
      mine('2026-01-01', 1_000, { groupId: 'old', location: { lat: 18.52, lng: 73.86 } }),
      mine('2026-01-03', 500, { groupId: 'old', category: 'fuel', location: { lat: 15.5, lng: 73.83 } }),
      mine('2026-05-01', 700, { groupId: 'new' }),
    ]);
    expect(trips.map((t) => t.groupId)).toEqual(['new', 'old']);
    expect(trips[1]).toMatchObject({ paise: 1_500, count: 2, spanDays: 3, places: 2 });
    expect(trips[1]!.categories.map((c) => [c.key, c.paise])).toEqual([['food', 1_000], ['fuel', 500]]);
    // Pune to Panjim is about 336km as the crow flies.
    expect(trips[1]!.metres / 1000).toBeGreaterThan(325);
    expect(trips[1]!.metres / 1000).toBeLessThan(345);
    expect(trips[0]).toMatchObject({ places: 0, metres: 0 });
  });

  it('skips a group where they only paid for others', () => {
    expect(tripStats([mine('2026-01-01', 0)])).toEqual([]);
  });
});
