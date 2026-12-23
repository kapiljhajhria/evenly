import { describe, expect, it } from 'vitest';
import { setMoneyLocale } from '@app/shared';
import {
  buildExport,
  exportFileName,
  pdfDate,
  pdfMoney,
  zipEntryNames,
  zipFileName,
  type ExportExpense,
  type ExportInput,
} from './model.js';

const members = [
  { id: 'm-a', name: 'Asha' },
  { id: 'm-b', name: 'Bilal' },
];

const expense = (overrides: Partial<ExportExpense> = {}): ExportExpense => ({
  id: 'e1',
  type: 'expense',
  description: 'Dinner',
  note: null,
  date: '2026-08-22',
  time: null,
  amountPaise: 30001,
  paidBy: 'm-a',
  splits: [
    { memberId: 'm-a', input: 1, owedPaise: 15001 },
    { memberId: 'm-b', input: 1, owedPaise: 15000 },
  ],
  receiptPath: null,
  ...overrides,
});

const input = (overrides: Partial<ExportInput> = {}): ExportInput => ({
  groupName: 'Goa trip',
  currency: 'INR',
  closed: false,
  members,
  balances: { 'm-a': 15000, 'm-b': -15000 },
  expenses: [expense()],
  generatedAt: new Date(2026, 9, 10, 9, 5),
  ...overrides,
});

describe('pdf formatting', () => {
  it('uses ₹ with the embedded font', () => {
    expect(pdfMoney(123456, 'INR', true)).toBe('₹1,234.56');
  });

  it('spells the currency out without it, because Helvetica has no rupee glyph', () => {
    expect(pdfMoney(123456, 'INR')).toBe('Rs 1,234.56');
    expect(pdfMoney(5, 'INR')).toBe('Rs 0.05');
    expect(pdfMoney(123456, 'INR')).not.toContain('₹');
  });

  it('writes other currencies their own way, by code when the font cannot draw the sign', () => {
    expect(pdfMoney(123450, 'EUR', true)).toBe('€1,234.50');
    expect(pdfMoney(123450, 'EUR')).toBe('EUR 1234.50');
    expect(pdfMoney(1234, 'JPY', true)).toBe('¥1,234');
    setMoneyLocale('de-DE');
    expect(pdfMoney(123450, 'EUR', true)).toBe('1.234,50 €');
    setMoneyLocale('ar-EG');
    expect(pdfMoney(123450, 'EGP', true)).toBe('EGP 1234.50');
    setMoneyLocale('en');
  });

  it('formats dates like the app list, without depending on locale or timezone', () => {
    expect(pdfDate('2026-08-02')).toBe('02-aug-26');
    expect(pdfDate('2026-08-02', 'dd/mm/yyyy')).toBe('02/08/2026');
    expect(pdfDate('not-a-date')).toBe('not-a-date');
  });
});

describe('buildExport', () => {
  it('lists the ledger oldest first, ordered by time within a day', () => {
    const model = buildExport(
      input({
        expenses: [
          expense({ id: 'late', date: '2026-08-23', description: 'Late' }),
          expense({ id: 'evening', date: '2026-08-22', time: '20:00', description: 'Evening' }),
          expense({ id: 'morning', date: '2026-08-22', time: '08:30', description: 'Morning' }),
        ],
      }),
    );
    expect(model.ledgerRows.map((row) => row[1])).toEqual(['Morning', 'Evening', 'Late']);
    expect(model.ledgerRows[0]![0]).toBe('22-aug-26\n8:30 am');
  });

  it('shows each split with its exact paise, remainder included', () => {
    const [row] = buildExport(input()).ledgerRows;
    expect(row).toEqual(['22-aug-26', 'Dinner', 'Asha', 'Rs 300.01', 'Asha Rs 150.01\nBilal Rs 150.00']);
  });

  it('tags an expense that was never confirmed, and still says so on its receipt', () => {
    const model = buildExport(
      input({ expenses: [expense({ unconfirmed: true, receiptPath: 'receipts/g/e1.webp', receiptStatus: 'uploaded' })] }),
    );
    expect(model.ledgerRows[0]![1]).toBe('Dinner');
    expect(model.ledgerTags[0]).toEqual([{ kind: 'unconfirmed', label: 'Not confirmed' }]);
    expect(model.receipts[0]!.caption).toContain('Dinner [NOT CONFIRMED]');
  });

  it("uses the exporter's own date setting", () => {
    const model = buildExport(input({ dateFormat: 'd Mon yyyy' }));
    expect(model.ledgerRows[0]![0]).toBe('22 Aug 2026');
    expect(model.subtitle).toBe('Active group · exported 10 Oct 2026, 9:05 am');
  });

  it('leaves deleted entries out of the ledger, totals and receipts, and lists them separately', () => {
    const model = buildExport(
      input({
        members: [
          { id: 'm-a', name: 'Asha', uid: 'u-a' },
          { id: 'm-b', name: 'Bilal', uid: 'u-b' },
        ],
        expenses: [
          expense({ id: 'kept', description: 'Dinner' }),
          expense({
            id: 'gone',
            description: 'Duplicate dinner',
            receiptPath: 'receipts/g/gone.webp',
            deletedBy: 'u-b',
            deletedAtMs: new Date(2026, 7, 23, 10, 0).getTime(),
          }),
        ],
      }),
    );
    expect(model.ledgerRows.map((row) => row[1])).toEqual(['Dinner']);
    expect(model.totals).toMatchObject({ spentPaise: 30001, expenseCount: 1 });
    expect(model.receipts).toEqual([]);
    expect(model.deletedRows).toEqual([['22-aug-26', 'Duplicate dinner', 'Rs 300.01', 'Bilal, 23-aug-26, 10:00 am']]);
  });

  it('has no deleted section when nothing was deleted', () => {
    expect(buildExport(input()).deletedRows).toEqual([]);
  });

  it('prints ₹ when the PDF has a font for it, and keeps ZIP names plain', () => {
    const model = buildExport(input({ currencySigns: true, expenses: [expense({ receiptPath: 'receipts/g/a.webp' })] }));
    expect(model.ledgerRows[0]![3]).toBe('₹300.01');
    expect(model.ledgerRows[0]![4]).toBe('Asha ₹150.01\nBilal ₹150.00');
    expect(model.balanceRows[0]).toEqual(['Asha', 'is owed ₹150.00']);
    expect(model.receipts[0]!.caption).toBe('22-aug-26 · Dinner · ₹300.01 · paid by Asha');
    expect(model.receipts[0]!.fileStem).toBe('2026-08-22 Dinner Rs 300.01');
  });

  it('puts the note under the description', () => {
    const [row] = buildExport(input({ expenses: [expense({ note: 'Tip separate' })] })).ledgerRows;
    expect(row![1]).toBe('Dinner\nTip separate');
  });

  it('describes settlements by who paid whom and keeps them out of total spent', () => {
    const model = buildExport(
      input({
        expenses: [
          expense(),
          expense({
            id: 's1',
            type: 'settlement',
            description: 'Settled up',
            paidBy: 'm-b',
            amountPaise: 15000,
            splits: [{ memberId: 'm-a', input: 15000, owedPaise: 15000 }],
          }),
        ],
      }),
    );
    expect(model.ledgerRows[1]).toEqual(['22-aug-26', 'Bilal paid Asha (settlement)', 'Bilal', 'Rs 150.00', '—']);
    expect(model.totals).toEqual({ spentPaise: 30001, expenseCount: 1, settlementCount: 1, personalPaise: 0 });
  });

  it('lists the transfers of a payment made in several goes', () => {
    const [row] = buildExport(
      input({
        expenses: [
          expense({
            type: 'settlement',
            description: 'Settled up',
            paidBy: 'm-b',
            amountPaise: 15000,
            splits: [{ memberId: 'm-a', input: 15000, owedPaise: 15000 }],
            parts: [{ amountPaise: 10000, note: 'UPI 4821' }, { amountPaise: 5000, note: null }],
          }),
        ],
      }),
    ).ledgerRows;
    expect(row![4]).toBe('2 transfers:\n1. Rs 100.00 UPI 4821\n2. Rs 50.00');
  });

  it('collects receipts in ledger order with a caption each', () => {
    const model = buildExport(
      input({
        expenses: [
          expense({ id: 'b', date: '2026-08-23', receiptPath: 'receipts/g/b.webp', description: 'Cab' }),
          expense({ id: 'none', date: '2026-08-21' }),
          expense({ id: 'a', date: '2026-08-22', receiptPath: 'receipts/g/a.jpg' }),
        ],
      }),
    );
    expect(model.receipts).toEqual([
      { expenseId: 'a', path: 'receipts/g/a.jpg', caption: '22-aug-26 · Dinner · Rs 300.01 · paid by Asha', fileStem: '2026-08-22 Dinner Rs 300.01' },
      { expenseId: 'b', path: 'receipts/g/b.webp', caption: '23-aug-26 · Cab · Rs 300.01 · paid by Asha', fileStem: '2026-08-23 Cab Rs 300.01' },
    ]);
  });

  it('includes every receipt on an entry, numbered, in the order attached', () => {
    const model = buildExport(
      input({
        expenses: [
          expense({
            id: 'e1',
            type: 'settlement',
            description: 'Settled up',
            paidBy: 'm-b',
            amountPaise: 15000,
            splits: [{ memberId: 'm-a', input: 15000, owedPaise: 15000 }],
            receiptStatus: 'uploaded',
            receiptPath: 'receipts/g/e1.webp',
            receipts: {
              later1: { path: 'receipts/g/e1_later1.pdf', status: 'uploaded', addedAt: 2 },
              still1: { path: null, status: 'pending', addedAt: 3 },
              first1: { path: 'receipts/g/e1_first1.jpg', status: 'uploaded', addedAt: 1 },
            },
          }),
        ],
      }),
    );
    expect(model.receipts.map((r) => r.path)).toEqual([
      'receipts/g/e1.webp',
      'receipts/g/e1_first1.jpg',
      'receipts/g/e1_later1.pdf',
    ]);
    expect(model.receipts[1]!.caption).toBe(
      '22-aug-26 · Bilal paid Asha (settlement) · Rs 150.00 · paid by Bilal · file 2 of 3',
    );
    expect(zipEntryNames(model.receipts)).toEqual([
      'receipts/2026-08-22 Bilal paid Asha (settlement) Rs 150.00 - 1 of 3.webp',
      'receipts/2026-08-22 Bilal paid Asha (settlement) Rs 150.00 - 2 of 3.jpg',
      'receipts/2026-08-22 Bilal paid Asha (settlement) Rs 150.00 - 3 of 3.pdf',
    ]);
  });

  it('summarises balances and the transfers that clear them', () => {
    const model = buildExport(input());
    expect(model.balanceRows).toEqual([
      ['Asha', 'is owed Rs 150.00'],
      ['Bilal', 'owes Rs 150.00'],
    ]);
    expect(model.transferRows).toEqual([['Bilal', 'Asha', 'Rs 150.00']]);
  });

  it('spells out the middle step when the plan skips one', () => {
    // Kapil paid 900 for all three, Prabhakar 300 for all three: Mihir owes
    // Prabhakar 100 directly, but the plan sends all of Mihir's money to Kapil.
    const three = [
      { id: 'k', name: 'Kapil' },
      { id: 'm', name: 'Mihir' },
      { id: 'p', name: 'Prabhakar' },
    ];
    const each = (amount: number) => ['k', 'm', 'p'].map((memberId) => ({ memberId, input: 1, owedPaise: amount }));
    const model = buildExport(
      input({
        members: three,
        balances: { k: 50000, m: -40000, p: -10000 },
        simplifyDebts: true,
        expenses: [
          expense({ id: 'e1', amountPaise: 90000, paidBy: 'k', splits: each(30000) }),
          expense({ id: 'e2', amountPaise: 30000, paidBy: 'p', splits: each(10000) }),
        ],
      }),
    );
    expect(model.planNote).toBeNull();
    expect(model.directRows).toEqual([
      ['Mihir', 'Kapil', 'Rs 300.00'],
      ['Prabhakar', 'Kapil', 'Rs 200.00'],
      ['Mihir', 'Prabhakar', 'Rs 100.00'],
    ]);
    expect(model.shortcutLines).toEqual([
      'Mihir owes Prabhakar Rs 100.00, and Prabhakar owes Kapil. So Mihir pays that Rs 100.00 straight to Kapil, and Prabhakar pays Kapil Rs 100.00 less.',
    ]);
    expect(model.transferRows).toEqual([
      ['Mihir', 'Kapil', 'Rs 400.00'],
      ['Prabhakar', 'Kapil', 'Rs 100.00'],
    ]);
    expect(model.transferNotes).toEqual([
      'Rs 300.00 own debt to Kapil\n+ Rs 100.00 owed to Prabhakar, paid to Kapil instead',
      'Rs 200.00 own debt to Kapil\n- Rs 100.00 Mihir pays this part for them',
    ]);
  });

  it('uses the direct debts as the transfers by default', () => {
    const three = [
      { id: 'k', name: 'Kapil' },
      { id: 'm', name: 'Mihir' },
      { id: 'p', name: 'Prabhakar' },
    ];
    const each = (amount: number) => ['k', 'm', 'p'].map((memberId) => ({ memberId, input: 1, owedPaise: amount }));
    const model = buildExport(
      input({
        members: three,
        balances: { k: 50000, m: -40000, p: -10000 },
        expenses: [
          expense({ id: 'e1', amountPaise: 90000, paidBy: 'k', splits: each(30000) }),
          expense({ id: 'e2', amountPaise: 30000, paidBy: 'p', splits: each(10000) }),
        ],
      }),
    );
    expect(model.transferRows).toEqual([
      ['Mihir', 'Kapil', 'Rs 300.00'],
      ['Prabhakar', 'Kapil', 'Rs 200.00'],
      ['Mihir', 'Prabhakar', 'Rs 100.00'],
    ]);
    expect(model.directRows).toEqual([]);
    expect(model.shortcutLines).toEqual([]);
    expect(model.transferNotes).toEqual(['', '', '']);
    expect(model.planNote).toBeNull();
  });

  it("keeps only one member's balance and payments in their view", () => {
    const three = [
      { id: 'k', name: 'Kapil' },
      { id: 'm', name: 'Mihir' },
      { id: 'p', name: 'Prabhakar' },
    ];
    const each = (amount: number) => ['k', 'm', 'p'].map((memberId) => ({ memberId, input: 1, owedPaise: amount }));
    const model = buildExport(
      input({
        members: three,
        balances: { k: 50000, m: -40000, p: -10000 },
        viewMemberId: 'p',
        myMemberId: 'p',
        expenses: [
          expense({ id: 'e1', amountPaise: 90000, paidBy: 'k', splits: each(30000) }),
          expense({ id: 'e2', amountPaise: 30000, paidBy: 'p', splits: each(10000) }),
        ],
      }),
    );
    expect(model.title).toBe("Goa trip — Prabhakar's view");
    expect(model.balanceRows).toEqual([['Prabhakar', 'owes Rs 100.00']]);
    expect(model.transferRows).toEqual([
      ['Prabhakar', 'Kapil', 'Rs 200.00'],
      ['Mihir', 'Prabhakar', 'Rs 100.00'],
    ]);
    expect(model.groupInsights).toBeNull();
    expect(model.myInsights?.heading).toBe('Your insights — Prabhakar');
  });

  it('adds no steps when nothing is re-routed', () => {
    const model = buildExport(input());
    expect(model.directRows).toEqual([]);
    expect(model.shortcutLines).toEqual([]);
    expect(model.transferNotes).toEqual(['']);
  });

  it('has nothing to transfer once settled', () => {
    // The dinner, then Bilal paying Asha back in full: no balances, no debts.
    const paidBack = expense({
      id: 's1',
      type: 'settlement',
      description: 'Settled up',
      date: '2026-08-23',
      amountPaise: 15000,
      paidBy: 'm-b',
      splits: [{ memberId: 'm-a', input: 15000, owedPaise: 15000 }],
    });
    const model = buildExport(input({ balances: {}, closed: true, expenses: [expense(), paidBack] }));
    expect(model.transferRows).toEqual([]);
    expect(model.balanceRows.map((row) => row[1])).toEqual(['settled up', 'settled up']);
    expect(model.subtitle).toBe('Closed group · exported 10-oct-26, 9:05 am');
  });

  it('names members who are no longer in the group rather than dropping the row', () => {
    const [row] = buildExport(input({ members: [members[0]!] })).ledgerRows;
    expect(row![4]).toContain('Removed member Rs 150.00');
  });
});

describe('exportFileName', () => {
  it('slugs the group name and dates the file', () => {
    expect(exportFileName('Goa Trip — 2026!', new Date(2026, 9, 10))).toBe('evenly-goa-trip-2026-2026-10-10.pdf');
  });

  it('falls back when the name has nothing usable', () => {
    expect(exportFileName('गोवा', new Date(2026, 0, 5))).toBe('evenly-group-2026-01-05.pdf');
  });
});

describe('zip entries', () => {
  it('names each original receipt by date, description and amount, keeping its type', () => {
    const model = buildExport(
      input({
        expenses: [
          expense({ id: 'a', description: 'Hotel', amountPaise: 1200000, receiptPath: 'receipts/g/a.pdf' }),
          expense({ id: 'b', description: 'Dinner', receiptPath: 'receipts/g/b.webp', date: '2026-08-23' }),
        ],
      }),
    );
    expect(zipEntryNames(model.receipts)).toEqual([
      'receipts/2026-08-22 Hotel Rs 12000.00.pdf',
      'receipts/2026-08-23 Dinner Rs 300.01.webp',
    ]);
  });

  it('keeps same-day duplicates apart', () => {
    const names = zipEntryNames([
      { path: 'receipts/g/1.jpg', fileStem: '2026-08-22 Cab Rs 200.00' },
      { path: 'receipts/g/2.jpg', fileStem: '2026-08-22 Cab Rs 200.00' },
      { path: 'receipts/g/3.JPG', fileStem: '2026-08-22 cab Rs 200.00' },
    ]);
    expect(names).toEqual([
      'receipts/2026-08-22 Cab Rs 200.00.jpg',
      'receipts/2026-08-22 Cab Rs 200.00 (2).jpg',
      'receipts/2026-08-22 cab Rs 200.00 (3).jpg',
    ]);
  });

  it('strips characters file systems reject, and folders hidden in a description', () => {
    expect(zipEntryNames([{ path: 'r/x.webp', fileStem: '2026-08-22 a/b: c?*"<>| d\\..\\e' }])).toEqual([
      'receipts/2026-08-22 a b c d .. e.webp',
    ]);
  });

  it('never produces an empty name', () => {
    expect(zipEntryNames([{ path: 'r/x.pdf', fileStem: '///' }])).toEqual(['receipts/receipt.pdf']);
  });

  it('names the zip like the PDF', () => {
    expect(zipFileName('Goa Trip', new Date(2026, 9, 10))).toBe('evenly-goa-trip-2026-10-10.zip');
  });
});

describe('buildExport — insights', () => {
  const trip = input({
    expenses: [
      expense({ id: 'dinner', category: 'food', date: '2026-08-22' }),
      expense({
        id: 'hotel',
        description: 'Hotel',
        category: 'stay',
        date: '2026-08-23',
        amountPaise: 100000,
        paidBy: 'm-b',
        splits: [
          { memberId: 'm-a', input: 1, owedPaise: 50000 },
          { memberId: 'm-b', input: 1, owedPaise: 50000 },
        ],
      }),
      expense({
        id: 'pay',
        type: 'settlement',
        description: 'Settled up',
        amountPaise: 5000,
        paidBy: 'm-b',
        splits: [{ memberId: 'm-a', input: 5000, owedPaise: 5000 }],
      }),
      expense({ id: 'gone', amountPaise: 99999, deletedBy: 'u1', deletedAtMs: 1 }),
    ],
    myMemberId: 'm-b',
  });

  it('adds group insights by category, member and day, leaving out payments and deleted entries', () => {
    const { groupInsights } = buildExport(trip);
    expect(groupInsights?.summary).toBe(
      'Spent Rs 1,300.01 · 2 expenses 22-aug-26 – 23-aug-26 (2 days) · Rs 650.01 a day on average',
    );
    expect(groupInsights?.categoryRows).toEqual([
      ['Stay', 'Rs 1,000.00', '77%'],
      ['Food', 'Rs 300.01', '23%'],
    ]);
    expect(groupInsights?.memberRows).toEqual([
      ['Asha', 'Rs 650.01', 'Rs 300.01'],
      ['Bilal', 'Rs 650.00', 'Rs 1,000.00'],
    ]);
    expect(groupInsights?.dayRows).toEqual([
      ['22-aug-26', 'Rs 300.01', '1', 'Food'],
      ['23-aug-26', 'Rs 1,000.00', '1', 'Stay'],
    ]);
  });

  it("adds the exporter's own share and what they paid", () => {
    const { myInsights } = buildExport(trip);
    expect(myInsights?.heading).toBe('Your insights — Bilal');
    expect(myInsights?.summary).toContain('Share Rs 650.00 · paid Rs 1,000.00 · 2 expenses');
    expect(myInsights?.memberRows).toEqual([]);
    expect(myInsights?.categoryRows.map((row) => row[0])).toEqual(['Stay', 'Food']);
  });

  it('has no personal section for someone outside the group, and none at all before anything is spent', () => {
    expect(buildExport({ ...trip, myMemberId: 'not-a-member' }).myInsights).toBeNull();
    const empty = buildExport(input({ expenses: [] }));
    expect(empty.groupInsights).toBeNull();
    expect(empty.myInsights).toBeNull();
  });

  it('tags each entry with its category, and marks personal expenses', () => {
    const model = buildExport({
      ...trip,
      expenses: [
        ...trip.expenses,
        expense({
          id: 'mine',
          description: 'Bike fuel',
          category: 'fuel',
          date: '2026-08-24',
          amountPaise: 60000,
          splits: [{ memberId: 'm-a', input: 60000, owedPaise: 60000 }],
        }),
      ],
    });
    const at = (description: string) => model.ledgerRows.findIndex((row) => row[1] === description);
    expect(model.ledgerTags[at('Dinner')]).toEqual([{ kind: 'category', key: 'food', label: 'Food' }]);
    expect(model.ledgerTags[at('Bike fuel')]).toEqual([
      { kind: 'personal', label: 'Personal · just Asha' },
      { kind: 'category', key: 'fuel', label: 'Fuel' },
    ]);
    expect(model.ledgerTags[at('Bilal paid Asha (settlement)')]).toEqual([]);
    expect(model.totals.personalPaise).toBe(60000);
    expect(model.groupInsights?.categoryKeys).toEqual(['stay', 'fuel', 'food']);
  });
});
