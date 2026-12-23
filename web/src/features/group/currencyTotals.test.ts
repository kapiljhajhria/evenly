import { describe, expect, it } from 'vitest';
import { totalsByCurrency } from './currencyTotals.js';

describe('totalsByCurrency', () => {
  it('sums each currency on its own, never together', () => {
    expect(
      totalsByCurrency([
        { currency: 'INR', net: 5000 },
        { currency: 'EUR', net: -300 },
        { currency: 'INR', net: -2000 },
      ]),
    ).toEqual([
      { currency: 'INR', owed: 5000, owe: 2000, largest: 5000 },
      { currency: 'EUR', owed: 0, owe: 300, largest: 300 },
    ]);
  });

  it('puts the currency with money outstanding before one that is settled', () => {
    const totals = totalsByCurrency([
      { currency: 'INR', net: 0 },
      { currency: 'INR', net: 0 },
      { currency: 'JPY', net: 1200 },
    ]);
    expect(totals.map((t) => t.currency)).toEqual(['JPY', 'INR']);
  });
});
