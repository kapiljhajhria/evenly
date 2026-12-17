import { describe, expect, it } from 'vitest';
import { spreadTab, TabError, upsertTabDay } from './tab.js';

const day = (pricePaise: number | null) => ({ pricePaise });

describe('spreadTab', () => {
  it('keeps priced days and shares the rest equally', () => {
    // Paid 8400; days 2 and 4 priced at 1200 and 2000, 5200 left for 3 days.
    expect(spreadTab(840000, [day(null), day(120000), day(null), day(200000), day(null)])).toEqual([
      173334, 120000, 173333, 200000, 173333,
    ]);
  });

  it('always sums to what was paid', () => {
    const days = [day(null), day(333), day(null), day(null)];
    const out = spreadTab(100001, days);
    expect(out.reduce((a, b) => a + b, 0)).toBe(100001);
  });

  it('spreads evenly when nothing is priced', () => {
    expect(spreadTab(1000, [day(null), day(null), day(null)])).toEqual([334, 333, 333]);
  });

  it('accepts every day priced when they match the payment', () => {
    expect(spreadTab(300, [day(100), day(200)])).toEqual([100, 200]);
  });

  it.each([
    ['priced days exceed the payment', 250, [day(100), day(200)]],
    ['every day priced but the total differs', 400, [day(100), day(200)]],
    ['too little left for the unpriced days', 101, [day(100), day(null), day(null)]],
    ['nothing paid', 0, [day(null)]],
    ['no days', 100, []],
    ['a zero price', 100, [day(0), day(null)]],
  ])('refuses when %s', (_label, total, days) => {
    expect(() => spreadTab(total, days)).toThrow(TabError);
  });
});

describe('upsertTabDay', () => {
  it('inserts in date order and replaces the same date', () => {
    const a = { date: '2026-12-02', items: 'tea', pricePaise: null };
    const b = { date: '2026-12-01', items: 'dinner', pricePaise: 50000 };
    const days = upsertTabDay(upsertTabDay([], a), b);
    expect(days.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(upsertTabDay(days, { ...a, items: 'tea, beer' })).toEqual([b, { ...a, items: 'tea, beer' }]);
  });
});
