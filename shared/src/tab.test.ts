import { describe, expect, it } from 'vitest';
import {
  mayManageSettledTab,
  settleOf,
  cleanTabBill, normalizeTab, planTabResettle, splitQtyFromName, tabExpenseFields, spreadTab, TabError, tabBreakdown, tabExpenses, tabRepeats, tabSuggestions, upsertTabBill,
  type TabBill,
} from './tab.js';

const entry = (pricePaise: number | null) => ({ pricePaise });

const bill = (overrides: Partial<TabBill> = {}): TabBill => ({
  id: 'b1',
  date: '2026-12-01',
  time: null,
  label: '',
  items: [{ name: 'thali', category: 'food', pricePaise: null }],
  ...overrides,
});

describe('spreadTab', () => {
  it('keeps priced entries and shares the rest equally', () => {
    // Paid 8400; two priced at 1200 and 2000, 5200 left for 3.
    expect(spreadTab(840000, [entry(null), entry(120000), entry(null), entry(200000), entry(null)])).toEqual([
      173334, 120000, 173333, 200000, 173333,
    ]);
  });

  it('always sums to what was paid', () => {
    const out = spreadTab(100001, [entry(null), entry(333), entry(null), entry(null)]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(100001);
  });

  it('keeps every price as it is when they match the payment', () => {
    expect(spreadTab(300, [entry(100), entry(200)])).toEqual([100, 200]);
  });

  it('spreads tax over fully priced items in proportion, as the bill charged it', () => {
    // Beer 666.67 and peanuts 245.00 before 5% GST; 957.00 paid.
    expect(spreadTab(95700, [entry(66667), entry(24500)])).toEqual([69982, 25718]);
  });

  it('spreads a discount the same way', () => {
    const out = spreadTab(900, [entry(333), entry(333), entry(334)]);
    expect(out).toEqual([300, 300, 300]);
  });

  it('puts rounding paise on the largest remainders and still sums exactly', () => {
    const out = spreadTab(1001, [entry(1), entry(1), entry(1)]);
    expect(out).toEqual([334, 334, 333]);
  });

  it.each([
    ['priced entries exceed the payment with unpriced ones left', 250, [entry(100), entry(200), entry(null)]],
    ['too little left for the unpriced entries', 101, [entry(100), entry(null), entry(null)]],
    ['nothing paid', 0, [entry(null)]],
    ['nothing logged', 100, []],
    ['a zero price', 100, [entry(0), entry(null)]],
  ])('refuses when %s', (_label, total, entries) => {
    expect(() => spreadTab(total, entries)).toThrow(TabError);
  });
});

describe('normalizeTab', () => {
  const base = {
    name: 'Lodge', createdBy: 'u', status: 'open' as const, paidPaise: null,
    createdAt: 0, updatedAt: 0, settledAt: null,
  };

  it('reads a tab saved as days: one bill per day, spread exactly as before', () => {
    const days = [
      { date: '2026-12-01', items: 'thali, chai', pricePaise: null },
      { date: '2026-12-02', items: 'dinner', pricePaise: 50000 },
    ];
    const tab = normalizeTab({ ...base, days }, '2026-11-30');
    expect(tab.startDate).toBe('2026-12-01');
    expect(tab.endDate).toBeNull();
    expect(tab.bills.map((b) => [b.date, b.items[0]!.name, b.items[0]!.pricePaise])).toEqual([
      ['2026-12-01', 'thali, chai', null],
      ['2026-12-02', 'dinner', 50000],
    ]);
    expect(tabExpenses(80000, tab.bills).map((e) => e.amountPaise)).toEqual(spreadTab(80000, days));
    expect('days' in tab).toBe(false);
  });

  it('keeps a stored start date, and falls back when nothing is logged', () => {
    expect(normalizeTab({ ...base, bills: [bill()], startDate: '2026-11-28' }, 'x').startDate).toBe('2026-11-28');
    expect(normalizeTab({ ...base, bills: [] }, '2026-11-30').startDate).toBe('2026-11-30');
  });
});

describe('upsertTabBill', () => {
  it('orders by date then time, and replaces by id', () => {
    const lunch = bill({ id: 'a', date: '2026-12-02', time: '13:00' });
    const breakfast = bill({ id: 'b', date: '2026-12-02', time: '08:30' });
    const earlier = bill({ id: 'c', date: '2026-12-01', time: null });
    const bills = [lunch, breakfast, earlier].reduce<TabBill[]>(upsertTabBill, []);
    expect(bills.map((b) => b.id)).toEqual(['c', 'b', 'a']);
    expect(upsertTabBill(bills, { ...lunch, label: 'Lunch' }).find((b) => b.id === 'a')!.label).toBe('Lunch');
    expect(upsertTabBill(bills, { ...lunch, label: 'Lunch' })).toHaveLength(3);
  });
});

describe('cleanTabBill', () => {
  const tab = { startDate: '2026-12-01' };

  it('trims, drops empty rows and files unknown categories under food', () => {
    const out = cleanTabBill(
      bill({
        label: ' Dinner ',
        items: [
          { name: ' Beer ', category: 'Drinks', pricePaise: 30000 },
          { name: '', category: 'food', pricePaise: null },
          { name: 'Dal', category: '', pricePaise: null },
        ],
      }),
      tab,
    );
    expect(out.label).toBe('Dinner');
    expect(out.items).toEqual([
      { name: 'Beer', category: 'drinks', pricePaise: 30000 },
      { name: 'Dal', category: 'food', pricePaise: null },
    ]);
  });

  it.each([
    ['dated before the tab started', bill({ date: '2026-11-30' })],
    ['no items', bill({ items: [{ name: ' ', category: 'food', pricePaise: null }] })],
    ['a priced item with no name', bill({ items: [{ name: '', category: 'food', pricePaise: 100 }] })],
    ['a zero price', bill({ items: [{ name: 'tea', category: 'food', pricePaise: 0 }] })],
    ['an item name too long to keep whole', bill({ items: [{ name: 'thali, '.repeat(20), category: 'food', pricePaise: null }] })],
  ])('refuses a bill with %s', (_label, b) => {
    expect(() => cleanTabBill(b, tab)).toThrow(TabError);
  });
});

describe('quantities', () => {
  const tab = { startDate: '2026-12-01' };

  it('stores a quantity only above one', () => {
    const out = cleanTabBill(
      bill({
        items: [
          { name: 'Masala Peanuts', category: 'snacks', pricePaise: 49000, qty: 2 },
          { name: 'Tea', category: 'food', pricePaise: 2000, qty: 1 },
        ],
      }),
      tab,
    );
    expect(out.items[0]).toEqual({ name: 'Masala Peanuts', category: 'snacks', pricePaise: 49000, qty: 2 });
    expect('qty' in out.items[1]!).toBe(false);
  });

  it.each([0, 1.5, 1000])('refuses a quantity of %s', (qty) => {
    expect(() => cleanTabBill(bill({ items: [{ name: 'Tea', category: 'food', pricePaise: null, qty }] }), tab)).toThrow(TabError);
  });

  it('names the quantity in the expense note', () => {
    const items = [{ name: 'Masala Peanuts', category: 'snacks', pricePaise: 49000, qty: 2 }];
    expect(tabExpenses(49000, [bill({ items })])[0]!.note).toBe('2× Masala Peanuts ₹490.00');
  });
});

describe('splitQtyFromName', () => {
  it.each([
    ['3× Americano', 'Americano', 3],
    ['2 x Mag Numb', 'Mag Numb', 2],
    ['2x Beer', 'Beer', 2],
    ['Americano x3', 'Americano', 3],
    ['Masala Peanuts', 'Masala Peanuts', 1],
    ['7Up', '7Up', 1],
  ])('reads %s', (input, name, qty) => {
    expect(splitQtyFromName(input)).toEqual({ name: qty === 1 ? input : name, qty });
  });
});

describe('tabRepeats', () => {
  const bills = [
    bill({ id: 'a', date: '2026-12-01', items: [
      { name: 'Kingfisher', category: 'drinks', pricePaise: 66000, qty: 3 },
      { name: 'Fish thali', category: 'food', pricePaise: 38000 },
      { name: 'Naan', category: 'food', pricePaise: 12000, qty: 2 },
    ] }),
    bill({ id: 'b', date: '2026-12-02', items: [
      { name: 'kingfisher ', category: 'drinks', pricePaise: 48000, qty: 2 },
      { name: 'Lime soda', category: 'drinks', pricePaise: 18000, qty: 2 },
      { name: 'KINGFISHER', category: 'drinks', pricePaise: null },
    ] }),
  ];

  it('adds up what was ordered more than once, most ordered first', () => {
    expect(tabRepeats(bills)).toEqual([
      { key: 'kingfisher', name: 'KINGFISHER', category: 'drinks', qty: 6, bills: 2, days: 2,
        amountPaise: 114000, unpricedQty: 1, minUnitPaise: 22000, maxUnitPaise: 24000 },
      // Two each: the costlier first. The single thali is left out.
      { key: 'lime soda', name: 'Lime soda', category: 'drinks', qty: 2, bills: 1, days: 1,
        amountPaise: 18000, unpricedQty: 0, minUnitPaise: 9000, maxUnitPaise: 9000 },
      { key: 'naan', name: 'Naan', category: 'food', qty: 2, bills: 1, days: 1,
        amountPaise: 12000, unpricedQty: 0, minUnitPaise: 6000, maxUnitPaise: 6000 },
    ]);
  });

  it('uses what was really paid once settled, unpriced orders included', () => {
    const { shares } = tabBreakdown(bills, 200000);
    expect(tabRepeats(bills, shares)[0]).toMatchObject({ qty: 6, amountPaise: 66000 + 48000 + 18000 });
  });

  it('is empty when nothing repeats', () => {
    expect(tabRepeats([])).toEqual([]);
    expect(tabRepeats([bill({ items: [{ name: 'Tea', category: 'drinks', pricePaise: 2000 }] })])).toEqual([]);
  });
});

describe('tabSuggestions', () => {
  const americano = (id: string, date: string, pricePaise: number | null, name = 'Cafe Americano') =>
    bill({ id, date, items: [{ name, category: 'drinks', pricePaise }] });

  it('offers the most ordered first, with the latest price of one', () => {
    const bills = [
      americano('a', '2026-12-01', 18000),
      americano('b', '2026-12-02', 20000, 'cafe  americano'),
      americano('c', '2026-12-03', null),
      bill({ id: 'd', date: '2026-12-03', items: [{ name: 'Masala Peanuts', category: 'snacks', pricePaise: 49000, qty: 2 }] }),
    ];
    expect(tabSuggestions(bills)).toEqual([
      // Latest spelling wins; the unpriced latest order keeps the last known price.
      { name: 'Cafe Americano', category: 'drinks', unitPaise: 20000, count: 3 },
      { name: 'Masala Peanuts', category: 'snacks', unitPaise: 24500, count: 1 },
    ]);
  });

  it('offers the price of one for an item saved with its count in the name', () => {
    // Saved before quantities existed: the price was the whole line.
    const base = {
      name: 'Lodge', createdBy: 'u', status: 'open' as const, paidPaise: null, createdAt: 0, updatedAt: 0, settledAt: null,
    };
    const stored = [bill({ items: [{ name: '3× Cafe Americano', category: 'drinks', pricePaise: 54000 }] })];
    const tab = normalizeTab({ ...base, bills: stored }, '2026-12-01');
    expect(tab.bills[0]!.items[0]).toEqual({ name: 'Cafe Americano', category: 'drinks', pricePaise: 54000, qty: 3 });
    expect(tabSuggestions(tab.bills)[0]).toMatchObject({ name: 'Cafe Americano', unitPaise: 18000 });
  });

  it('leaves out days logged as one long list before items existed', () => {
    expect(tabSuggestions([bill({ items: [{ name: 'thali, chai, '.repeat(10), category: 'food', pricePaise: null }] })])).toEqual([]);
  });
});

describe('planTabResettle', () => {
  const next = (date: string, category: string, amountPaise: number, note = 'n') => ({ date, category, amountPaise, note });
  const old = (id: string, date: string, category: string, amountPaise: number, note = 'n') =>
    ({ id, date, category, amountPaise, note });

  it('changes nothing for a cosmetic edit that leaves every amount and note alone', () => {
    const plan = planTabResettle([old('a', '2026-12-18', 'food', 100)], [next('2026-12-18', 'food', 100)]);
    expect(plan).toEqual({ update: [{ id: 'a', expense: next('2026-12-18', 'food', 100), changed: false }], create: [], remove: [] });
  });

  it('updates in place, creates new day-and-category pairs and removes vanished ones', () => {
    const plan = planTabResettle(
      [old('food', '2026-12-18', 'food', 600), old('drinks', '2026-12-18', 'drinks', 400)],
      [next('2026-12-18', 'food', 700, 'more'), next('2026-12-18', 'snacks', 300)],
    );
    expect(plan.update).toEqual([{ id: 'food', expense: next('2026-12-18', 'food', 700, 'more'), changed: true }]);
    expect(plan.create).toEqual([next('2026-12-18', 'snacks', 300)]);
    expect(plan.remove).toEqual(['drinks']);
  });

  it('removes a duplicate day-and-category left by an old hand edit', () => {
    const plan = planTabResettle(
      [old('a', '2026-12-18', 'food', 100), old('b', '2026-12-18', 'food', 50)],
      [next('2026-12-18', 'food', 150)],
    );
    expect(plan.update.map((u) => u.id)).toEqual(['a']);
    expect(plan.remove).toEqual(['b']);
  });
});

describe('tabExpenseFields', () => {
  it('splits equally between the settle members and links the tab', () => {
    const fields = tabExpenseFields({
      tabId: 't1', tabName: ' Lodge ', createdBy: 'u1',
      expense: { date: '2026-12-18', category: 'drinks', amountPaise: 1001, note: 'Beer' },
      settle: { paidBy: 'a', splitWith: ['a', 'b'] },
    });
    expect(fields).toMatchObject({ description: 'Lodge', paidBy: 'a', tabId: 't1', category: 'drinks', splitType: 'equal' });
    expect(fields.splits.reduce((s, x) => s + x.owedPaise, 0)).toBe(1001);
  });
});

describe('tabBreakdown', () => {
  it('adds up: printed prices plus tax and charges is what was paid', () => {
    const items = [
      { name: 'Mag Numb', category: 'drinks', pricePaise: 66667, qty: 2 },
      { name: 'Masala Peanuts', category: 'snacks', pricePaise: 24500 },
    ];
    expect(tabBreakdown([bill({ items })], 95700)).toEqual({
      printedPaise: 91167, unpricedCount: 0, paidPaise: 95700, differencePaise: 4533, shares: [69982, 25718],
    });
  });

  it('has no shares when the paid total no longer spreads', () => {
    expect(tabBreakdown([bill({ items: [{ name: 'Tea', category: 'food', pricePaise: 500 }, { name: 'x', category: 'food', pricePaise: null }] })], 100).shares).toBeNull();
  });
});

describe('tabExpenses', () => {
  it('writes one expense per day and category, summing to what was paid', () => {
    const bills = [
      bill({
        id: 'lunch', date: '2026-12-01', label: 'Lunch',
        items: [
          { name: 'Thali', category: 'food', pricePaise: 40000 },
          { name: 'Beer', category: 'drinks', pricePaise: 30000 },
        ],
      }),
      bill({
        id: 'dinner', date: '2026-12-01', label: 'Dinner',
        items: [
          { name: 'Biryani', category: 'food', pricePaise: null },
          { name: 'Whisky', category: 'drinks', pricePaise: 50000 },
        ],
      }),
      bill({ id: 'next', date: '2026-12-02', items: [{ name: 'Tea', category: 'food', pricePaise: null }] }),
    ];
    const out = tabExpenses(160000, bills);
    expect(out.map(({ date, category, amountPaise }) => [date, category, amountPaise])).toEqual([
      ['2026-12-01', 'food', 40000 + 20000],
      ['2026-12-01', 'drinks', 80000],
      ['2026-12-02', 'food', 20000],
    ]);
    expect(out[1]!.note).toBe('Lunch: Beer ₹300.00\nDinner: Whisky ₹500.00');
    expect(out.reduce((sum, e) => sum + e.amountPaise, 0)).toBe(160000);
  });

  it('says in each note how much tax and charges it holds', () => {
    const items = [
      { name: 'Mag Numb', category: 'drinks', pricePaise: 66667, qty: 2 },
      { name: 'Masala Peanuts', category: 'snacks', pricePaise: 24500 },
    ];
    const [drinks, snacks] = tabExpenses(95700, [bill({ label: 'Bar', items })]);
    expect(drinks!.note).toBe('Bar: 2× Mag Numb ₹666.67\nIncludes ₹33.15 tax and charges.');
    expect(snacks!.note).toBe('Bar: Masala Peanuts ₹245.00\nIncludes ₹12.18 tax and charges.');
  });

  it('keeps the tax line even when the item list is cut short', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ name: `Item number ${i} `.repeat(4).trim(), category: 'food', pricePaise: 100 }));
    const note = tabExpenses(5000, [bill({ items })])[0]!.note;
    expect(note.length).toBeLessThanOrEqual(500);
    expect(note.endsWith('Includes ₹10.00 tax and charges.')).toBe(true);
  });

  it('keeps a long item list within the expense note cap', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ name: `Item number ${i} `.repeat(4), category: 'food', pricePaise: null }));
    expect(tabExpenses(4000, [bill({ items })])[0]!.note.length).toBeLessThanOrEqual(500);
  });
});

describe('settleOf', () => {
  it('prefers the stored settle', () => {
    const settle = { paidBy: 'm1', splitWith: ['m1', 'm2'], paidPaise: 500 };
    expect(settleOf({ settle, paidPaise: 500 }, [])).toBe(settle);
  });
  it('reads older tabs back from an expense', () => {
    const expense = { paidBy: 'm2', splits: [{ memberId: 'm1', owedPaise: 1, input: null }, { memberId: 'm2', owedPaise: 1, input: null }] };
    expect(settleOf({ paidPaise: 900 }, [expense])).toEqual({ paidBy: 'm2', splitWith: ['m1', 'm2'], paidPaise: 900 });
  });
  it('is null with nothing to go on', () => {
    expect(settleOf({ paidPaise: 900 }, [])).toBeNull();
  });
});

describe('mayManageSettledTab', () => {
  const base = { uid: 'u1', groupCreatedBy: 'boss', payerUid: 'u2', recordedBy: ['u1'] };
  it('lets the group creator', () => {
    expect(mayManageSettledTab({ ...base, uid: 'boss' })).toBe(true);
  });
  it('lets the payer and nobody else while the payer has an account', () => {
    expect(mayManageSettledTab({ ...base, uid: 'u2' })).toBe(true);
    expect(mayManageSettledTab(base)).toBe(false);
  });
  it('lets whoever recorded every expense while the payer is unclaimed', () => {
    expect(mayManageSettledTab({ ...base, payerUid: null })).toBe(true);
    expect(mayManageSettledTab({ ...base, payerUid: null, recordedBy: ['u1', 'u3'] })).toBe(false);
    expect(mayManageSettledTab({ ...base, payerUid: null, recordedBy: [] })).toBe(false);
  });
});
