import { describe, expect, it } from 'vitest';
import { ME, type MyExpense } from './personal.js';
import { daysWithin, timeAway, tripDays } from './tripDays.js';

const on = (groupId: string, ...dates: string[]): MyExpense[] =>
  dates.map((date) => ({
    groupId, date, type: 'expense', amountPaise: 100, paidBy: ME, category: 'food',
    splits: [{ memberId: ME, owedPaise: 100 }],
  }));

describe('tripDays', () => {
  it('counts from the first expense to the last, both included, whatever order they come in', () => {
    expect(tripDays(on('goa', '2026-03-05', '2026-03-01', '2026-03-03'))).toEqual([
      { groupId: 'goa', firstDate: '2026-03-01', lastDate: '2026-03-05', days: 5, isTrip: true },
    ]);
  });

  it('crosses a month, a leap day and a new year', () => {
    expect(tripDays(on('a', '2028-02-27', '2028-03-01'))[0]!.days).toBe(4);
    expect(tripDays(on('b', '2026-12-30', '2027-01-02'))[0]!.days).toBe(4);
  });

  it('leaves out what was booked long before and what came in long after', () => {
    const [trip] = tripDays(on('goa', '2026-02-01', '2026-03-10', '2026-03-11', '2026-03-13', '2026-04-20'));
    expect(trip).toMatchObject({ firstDate: '2026-03-10', lastDate: '2026-03-13', days: 4, isTrip: true });
  });

  it('allows a quiet week inside a trip, not more', () => {
    expect(tripDays(on('g', '2026-03-01', '2026-03-08'))[0]!.days).toBe(8);
    expect(tripDays(on('g', '2026-03-01', '2026-03-09'))[0]!.days).toBe(1);
  });

  it('does not take a shared home, monthly bills or one dinner for a trip', () => {
    const flat = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i * 5)).toISOString().slice(0, 10));
    expect(tripDays(on('flat', ...flat))[0]!.isTrip).toBe(false);
    expect(tripDays(on('bills', '2026-01-01', '2026-02-01', '2026-03-01', '2026-03-02', '2026-04-01'))[0]!.isTrip).toBe(false);
    expect(tripDays(on('dinner', '2026-01-01', '2026-01-01'))[0]!.isTrip).toBe(false);
  });

  it('counts all of a group with no main part, should the person call it a trip', () => {
    const dates = ['2026-01-01', '2026-01-12', '2026-01-24', '2026-02-05'];
    expect(tripDays(on('slow', ...dates), { slow: true })[0]).toMatchObject({ firstDate: '2026-01-01', lastDate: '2026-02-05', days: 36, isTrip: true });
  });

  it('takes the person at their word either way', () => {
    const all = tripDays([...on('dinner', '2026-01-01'), ...on('goa', '2026-03-01', '2026-03-03')], { dinner: true, goa: false });
    expect(all.map((t) => [t.groupId, t.isTrip])).toEqual([['goa', false], ['dinner', true]]);
  });

  it('is fine with nothing, and with a date that is not one', () => {
    expect(tripDays([])).toEqual([]);
    expect(tripDays(on('g', 'soon'))).toEqual([]);
  });
});

describe('timeAway', () => {
  const all = tripDays([
    ...on('newyear', '2025-12-30', '2026-01-02'),
    ...on('goa', '2026-03-01', '2026-03-06'),
    ...on('goa-friends', '2026-03-05', '2026-03-08'),
    ...on('dinner', '2026-05-01'),
  ]);

  it('adds up trips, counting a day on two of them once', () => {
    const away = timeAway(all, null);
    expect(away.trips.map((t) => t.groupId)).toEqual(['goa-friends', 'goa', 'newyear']);
    expect(away.days).toBe(4 + 8);
    expect(away.averageDays).toBeCloseTo((4 + 6 + 4) / 3);
  });

  it('keeps to the days inside a year or month, but averages whole trips', () => {
    expect(timeAway(all, '2025')).toMatchObject({ days: 2, averageDays: 4 });
    expect(timeAway(all, '2026').days).toBe(2 + 8);
    expect(timeAway(all, '2026-03').days).toBe(8);
    expect(daysWithin(all.find((t) => t.groupId === 'newyear')!, '2026')).toHaveLength(2);
  });

  it('has no average without trips', () => {
    expect(timeAway(all, '2024')).toEqual({ trips: [], days: 0, averageDays: 0 });
  });
});
