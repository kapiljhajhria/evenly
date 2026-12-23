import { describe, expect, it } from 'vitest';
import { addVisit, summarizeVisits, usageDay, VISIT_DAYS } from './usage.js';

const NOW = Date.UTC(2026, 11, 23, 12);
const DAY = 24 * 60 * 60 * 1000;
const ago = (n: number) => usageDay(NOW - n * DAY);

describe('usageDay', () => {
  it('turns over at midnight in India', () => {
    expect(usageDay(Date.UTC(2026, 11, 23, 18, 29))).toBe('2026-12-23');
    expect(usageDay(Date.UTC(2026, 11, 23, 18, 30))).toBe('2026-12-24');
  });
});

describe('addVisit', () => {
  it('starts a record, and stores nothing twice on one day', () => {
    const first = addVisit(null, 'IN', NOW);
    expect(first).toEqual({ country: 'IN', days: ['2026-12-23'] });
    expect(addVisit(first, 'IN', NOW + 1000)).toBeNull();
  });

  it('follows someone who travels', () => {
    expect(addVisit({ country: 'IN', days: [ago(0)] }, 'DE', NOW)).toEqual({ country: 'DE', days: [ago(0)] });
  });

  it('forgets days older than it needs', () => {
    const before = { country: 'IN', days: [ago(VISIT_DAYS), ago(VISIT_DAYS - 1)] };
    expect(addVisit(before, 'IN', NOW)!.days).toEqual([ago(VISIT_DAYS - 1), ago(0)]);
  });
});

describe('summarizeVisits', () => {
  const summary = summarizeVisits(
    [
      { country: 'IN', days: [ago(12), ago(11), ago(10), ago(3), ago(0)] },
      { country: 'IN', days: [ago(6)] },
      { country: null, days: [ago(29)] },
      { country: 'DE', days: [ago(40)] },
      { country: 'FR', days: [ago(VISIT_DAYS)] },
    ],
    NOW,
  );

  it('counts each person once per span', () => {
    expect([summary.today, summary.week, summary.month]).toEqual([1, 2, 3]);
  });

  it('sorts people by how often they came in the last 30 days', () => {
    expect(summary.frequency.map((f) => f.people)).toEqual([2, 0, 1, 0]);
  });

  it('has a row for every one of the last 30 days', () => {
    expect(summary.daily).toHaveLength(30);
    expect(summary.daily[0]).toEqual({ day: ago(29), people: 1 });
    expect(summary.daily.at(-1)).toEqual({ day: ago(0), people: 1 });
  });

  it('lists countries by people, unknown last, and leaves out who is long gone', () => {
    expect(summary.countries).toEqual([
      { country: 'IN', people: 2 },
      { country: 'DE', people: 1 },
      { country: null, people: 1 },
    ]);
  });

  it('is all zeroes with nobody', () => {
    const none = summarizeVisits([], NOW);
    expect([none.today, none.week, none.month, none.countries.length]).toEqual([0, 0, 0, 0]);
  });
});
