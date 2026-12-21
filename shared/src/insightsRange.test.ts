import { describe, expect, it } from 'vitest';
import {
  compareChronological,
  effectiveMinute,
  filterToRange,
  isWholeRange,
  rangeIndices,
  rangeSteps,
  stepAtOrAfter,
  stepAtOrBefore,
  type RangeExpense,
} from './insightsRange.js';
import { computeInsights } from './insights.js';

/** Local wall-clock millis, so the tests pass in any time zone. */
const at = (date: string, hh = 0, mm = 0): number => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y!, m! - 1, d!, hh, mm).getTime();
};

type Row = RangeExpense & {
  amountPaise: number;
  paidBy: string;
  splits: { memberId: string; owedPaise: number }[];
  category?: string;
};

const row = (id: string, overrides: Partial<Row>): Row => ({
  id,
  type: 'expense',
  date: '2026-11-10',
  amountPaise: 10_000,
  paidBy: 'a',
  splits: [{ memberId: 'a', owedPaise: 10_000 }],
  ...overrides,
});

const ids = (list: readonly { id: string }[]): string[] => list.map((e) => e.id);

describe('rangeSteps — chronological order', () => {
  it('orders by date, then time, then when recorded', () => {
    const list = [
      row('late', { date: '2026-11-11', time: '08:00', createdAt: at('2026-11-11', 9) }),
      row('evening', { time: '19:30', createdAt: at('2026-11-12', 1) }),
      row('morning', { time: '09:15', createdAt: at('2026-11-12', 2) }),
      row('morning2', { time: '09:15', createdAt: at('2026-11-12', 3) }),
    ];
    expect(ids(rangeSteps(list))).toEqual(['morning', 'morning2', 'evening', 'late']);
  });

  it('leaves out payments and deleted expenses', () => {
    const list = [
      row('a', { time: '10:00' }),
      row('pay', { type: 'settlement', time: '11:00' }),
      row('gone', { time: '12:00', deletedAt: { seconds: 1 } }),
      row('b', { time: '13:00' }),
    ];
    expect(ids(rangeSteps(list))).toEqual(['a', 'b']);
  });

  it('places an expense without a time at the moment it was recorded, if recorded that day', () => {
    const list = [
      row('timed-noon', { time: '12:00', createdAt: at('2026-11-12') }),
      row('untimed-morning', { createdAt: at('2026-11-10', 8, 30) }),
      row('untimed-evening', { createdAt: at('2026-11-10', 20, 0) }),
    ];
    expect(ids(rangeSteps(list))).toEqual(['untimed-morning', 'timed-noon', 'untimed-evening']);
    expect(effectiveMinute(list[1]!)).toBe(8 * 60 + 30);
  });

  it('puts an expense without a time, recorded on another day, at the start of its date, by createdAt', () => {
    const list = [
      row('timed', { time: '07:00', createdAt: at('2026-11-10', 7) }),
      row('later-entry-2', { createdAt: at('2026-11-15', 10) }),
      row('later-entry-1', { createdAt: at('2026-11-14', 10) }),
      row('prev-day', { date: '2026-11-09', time: '23:00', createdAt: at('2026-11-09', 23) }),
    ];
    expect(ids(rangeSteps(list))).toEqual(['prev-day', 'later-entry-1', 'later-entry-2', 'timed']);
    expect(effectiveMinute(list[1]!)).toBeNull();
  });

  it('accepts Timestamp-like createdAt and sorts a pending (missing) createdAt last among ties', () => {
    const list = [
      row('pending', { date: '2026-11-01', createdAt: null }),
      row('stamped', { date: '2026-11-01', createdAt: { toMillis: () => at('2026-11-20') } }),
    ];
    expect(ids(rangeSteps(list))).toEqual(['stamped', 'pending']);
    expect(compareChronological(list[1]!, list[0]!)).toBeLessThan(0);
  });
});

// A travel day: hotel settled in town A in the morning, a five-hour drive,
// dinner in town B that evening — plus a payment and a deleted entry.
const TRIP: Row[] = [
  row('a-dinner', { date: '2026-11-09', time: '20:00', category: 'food', amountPaise: 40_000, splits: [{ memberId: 'a', owedPaise: 40_000 }] }),
  row('a-hotel', { date: '2026-11-10', time: '09:00', category: 'stay', amountPaise: 300_000, splits: [{ memberId: 'a', owedPaise: 150_000 }, { memberId: 'b', owedPaise: 150_000 }] }),
  row('a-fuel', { date: '2026-11-10', time: '10:30', category: 'travel', amountPaise: 50_000, paidBy: 'b', splits: [{ memberId: 'b', owedPaise: 50_000 }] }),
  row('payback', { type: 'settlement', date: '2026-11-10', time: '12:00', amountPaise: 20_000, splits: [{ memberId: 'b', owedPaise: 20_000 }] }),
  row('b-dinner', { date: '2026-11-10', time: '19:45', category: 'food', amountPaise: 80_000, splits: [{ memberId: 'a', owedPaise: 40_000 }, { memberId: 'b', owedPaise: 40_000 }] }),
  row('b-deleted', { date: '2026-11-10', time: '21:00', amountPaise: 99_000, deletedAt: { seconds: 1 } }),
  row('b-hotel', { date: '2026-11-11', time: '09:00', category: 'stay', amountPaise: 200_000, paidBy: 'b', splits: [{ memberId: 'b', owedPaise: 200_000 }] }),
];

describe('filterToRange', () => {
  const steps = rangeSteps(TRIP);

  it('with no range, or one covering every step, returns everything unchanged', () => {
    expect(filterToRange(TRIP, steps, null)).toBe(TRIP);
    expect(filterToRange(TRIP, steps, { fromId: 'a-dinner', toId: 'b-hotel' })).toBe(TRIP);
    expect(isWholeRange(steps, null)).toBe(true);
    expect(isWholeRange(steps, { fromId: 'a-hotel', toId: 'b-hotel' })).toBe(false);
  });

  it('splits a single day: town A in the morning without town B that evening', () => {
    const townA = filterToRange(TRIP, steps, { fromId: 'a-hotel', toId: 'a-fuel' });
    expect(ids(townA)).toEqual(['a-hotel', 'a-fuel']);
    const insights = computeInsights(townA, ['a', 'b']);
    expect(insights.totalPaise).toBe(350_000);
    expect(insights.count).toBe(2);
    expect(insights.firstDate).toBe('2026-11-10');
    expect(insights.lastDate).toBe('2026-11-10');
  });

  it('keeps payments and deleted entries that fall inside, so insights still ignore them by its own rules', () => {
    const evening = filterToRange(TRIP, steps, { fromId: 'a-fuel', toId: 'b-hotel' });
    expect(ids(evening)).toEqual(['a-fuel', 'payback', 'b-dinner', 'b-deleted', 'b-hotel']);
    const insights = computeInsights(evening, ['a', 'b']);
    expect(insights.totalPaise).toBe(50_000 + 80_000 + 200_000);
    expect(insights.count).toBe(3);
  });

  it('a range of one expense holds just that expense', () => {
    expect(ids(filterToRange(TRIP, steps, { fromId: 'b-dinner', toId: 'b-dinner' }))).toEqual(['b-dinner']);
  });

  it('falls back to the ends when a boundary expense is gone, and swaps reversed ids', () => {
    expect(rangeIndices(steps, { fromId: 'missing', toId: 'a-fuel' })).toEqual([0, 2]);
    expect(rangeIndices(steps, { fromId: 'a-fuel', toId: 'missing' })).toEqual([2, steps.length - 1]);
    expect(rangeIndices(steps, { fromId: 'b-hotel', toId: 'a-hotel' })).toEqual([1, 4]);
  });
});

describe('stepAtOrAfter / stepAtOrBefore — typed bounds', () => {
  const steps = rangeSteps(TRIP);
  // steps: a-dinner(0) a-hotel(1) a-fuel(2) b-dinner(3) b-hotel(4)

  it('a date alone means the whole day', () => {
    expect(stepAtOrAfter(steps, { date: '2026-11-10' })).toBe(1);
    expect(stepAtOrBefore(steps, { date: '2026-11-10' })).toBe(3);
  });

  it('a time narrows within the day — morning only', () => {
    expect(stepAtOrAfter(steps, { date: '2026-11-10', time: '00:00' })).toBe(1);
    expect(stepAtOrBefore(steps, { date: '2026-11-10', time: '12:00' })).toBe(2);
    expect(stepAtOrAfter(steps, { date: '2026-11-10', time: '12:00' })).toBe(3);
  });

  it('is inclusive of an expense exactly at the bound', () => {
    expect(stepAtOrAfter(steps, { date: '2026-11-10', time: '10:30' })).toBe(2);
    expect(stepAtOrBefore(steps, { date: '2026-11-10', time: '10:30' })).toBe(2);
  });

  it('returns -1 when nothing lies on that side, and the ends otherwise', () => {
    expect(stepAtOrAfter(steps, { date: '2027-01-01' })).toBe(-1);
    expect(stepAtOrBefore(steps, { date: '2020-01-01' })).toBe(-1);
    expect(stepAtOrAfter(steps, { date: '2026-11-11', time: '09:01' })).toBe(-1);
    expect(stepAtOrAfter(steps, { date: '2020-01-01' })).toBe(0);
    expect(stepAtOrBefore(steps, { date: '2027-01-01' })).toBe(4);
  });
});
