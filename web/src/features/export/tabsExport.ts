import { categoryInfo, itemQty, moneyIn, pricedTotal, tabBreakdown, tabItems, type Tab, type WithId } from '@app/shared';

type DateLike = { toDate(): Date };
export type ExportTab = WithId<Tab<DateLike | null>>;

/**
 * Every tab in the group, bill by bill and item by item, for anyone who
 * wants to check one by hand. A settled tab carries the sum that explains
 * its expenses: printed prices + difference (tax, charges or a discount)
 * = paid, and each item's share of the paid total.
 *
 * Same conventions as the main export: *Paise is an integer, *Rupees the
 * same amount as a decimal string.
 */
export interface TabsJson {
  format: 'evenly-tabs/1';
  exportedAt: string;
  /** ISO 4217 code. */
  currency: string;
  notes: string[];
  tabs: TabJson[];
}

interface TabJson {
  id: string;
  name: string;
  status: 'open' | 'settled';
  startDate: string;
  endDate: string | null;
  settledAt: string | null;
  printedPaise: number;
  printedRupees: string;
  /** Settled tabs only. */
  paidPaise: number | null;
  paidRupees: string | null;
  /** paid − printed: tax and charges when positive, a discount when negative. Settled tabs only. */
  differencePaise: number | null;
  differenceRupees: string | null;
  /** The expenses settling wrote, when recorded. */
  expenseIds: string[];
  bills: {
    date: string;
    time: string | null;
    label: string;
    printedPaise: number;
    printedRupees: string;
    /** This bill's share of what was paid. Settled tabs only. */
    paidSharePaise: number | null;
    items: {
      name: string;
      category: string;
      categoryLabel: string;
      qty: number;
      /** The line as printed: qty × price each. null when no price was entered. */
      amountPaise: number | null;
      amountRupees: string | null;
      eachRupees: string | null;
      /** What this line came to once the paid total was spread. Settled tabs only. */
      paidSharePaise: number | null;
      paidShareRupees: string | null;
    }[];
  }[];
}

export function buildTabsJson(tabs: readonly ExportTab[], exportedAt: Date, currency: string): TabsJson {
  const money = moneyIn(currency);
  const rupees = (paise: number | null) => (paise === null ? null : money.plain(paise));
  return {
    format: 'evenly-tabs/1',
    exportedAt: exportedAt.toISOString(),
    currency,
    notes: [
      `Amounts are in ${currency}. Every *Paise field is a whole number of its smallest unit, whatever that is called (${10 ** money.digits} = 1 ${currency}); the matching *Rupees field is the same amount in ${currency} as a decimal string.`,
      'Bills print prices before tax. When a tab is settled, what was paid is spread over its items in proportion to their prices (items with no price share what is left), so printedPaise + differencePaise = paidPaise, and each item\'s paidSharePaise is what it actually cost.',
      'Settling writes one expense per day and category; expenseIds lists them, and their notes name the items.',
    ],
    tabs: tabs.map((tab) => {
      const settled = tab.status === 'settled' && tab.paidPaise !== null;
      const breakdown = settled ? tabBreakdown(tab.bills, tab.paidPaise!) : null;
      const shares = new Map(
        breakdown?.shares ? tabItems(tab.bills).map((e, i) => [e.item, breakdown.shares![i]!] as const) : [],
      );
      const printed = pricedTotal(tabItems(tab.bills).map((e) => e.item));
      return {
        id: tab.id,
        name: tab.name,
        status: tab.status,
        startDate: tab.startDate,
        endDate: tab.endDate,
        settledAt: tab.settledAt ? tab.settledAt.toDate().toISOString() : null,
        printedPaise: printed,
        printedRupees: money.plain(printed),
        paidPaise: breakdown?.paidPaise ?? null,
        paidRupees: rupees(breakdown?.paidPaise ?? null),
        differencePaise: breakdown?.differencePaise ?? null,
        differenceRupees: rupees(breakdown?.differencePaise ?? null),
        expenseIds: tab.expenseIds ?? [],
        bills: tab.bills.map((bill) => {
          const billPrinted = pricedTotal(bill.items);
          return {
            date: bill.date,
            time: bill.time,
            label: bill.label,
            printedPaise: billPrinted,
            printedRupees: money.plain(billPrinted),
            paidSharePaise: shares.size ? bill.items.reduce((sum, item) => sum + (shares.get(item) ?? 0), 0) : null,
            items: bill.items.map((item) => {
              const share = shares.get(item) ?? null;
              const qty = itemQty(item);
              return {
                name: item.name,
                category: item.category,
                categoryLabel: categoryInfo(item.category).label,
                qty,
                amountPaise: item.pricePaise,
                amountRupees: rupees(item.pricePaise),
                eachRupees: item.pricePaise === null ? null : money.plain(Math.round(item.pricePaise / qty)),
                paidSharePaise: share,
                paidShareRupees: rupees(share),
              };
            }),
          };
        }),
      };
    }),
  };
}
