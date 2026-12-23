export interface CurrencyTotals {
  currency: string;
  /** Owed to you, and owed by you, over all groups in this currency. */
  owed: number;
  owe: number;
  /** The largest single balance either way; at least 1, to divide by. */
  largest: number;
}

/** Your balances summed per currency. Most groups with money outstanding first, then most groups. */
export function totalsByCurrency(balances: readonly { currency: string; net: number }[]): CurrencyTotals[] {
  const found = new Map<string, CurrencyTotals & { open: number; groups: number }>();
  for (const { currency, net } of balances) {
    const t = found.get(currency) ?? { currency, owed: 0, owe: 0, largest: 1, open: 0, groups: 0 };
    found.set(currency, {
      currency,
      owed: t.owed + Math.max(0, net),
      owe: t.owe + Math.max(0, -net),
      largest: Math.max(t.largest, Math.abs(net)),
      open: t.open + (net === 0 ? 0 : 1),
      groups: t.groups + 1,
    });
  }
  return [...found.values()]
    .sort((a, b) => b.open - a.open || b.groups - a.groups)
    .map(({ currency, owed, owe, largest }) => ({ currency, owed, owe, largest }));
}
