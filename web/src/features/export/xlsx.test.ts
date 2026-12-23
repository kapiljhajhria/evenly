import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildXlsx, columnName, safeSheetName } from './xlsx.js';
import { buildSheets } from './spreadsheet.js';
import { buildTabsJson, type ExportTab } from './tabsExport.js';
import type { ExportJson } from './json.js';

describe('buildXlsx', () => {
  const unzip = (bytes: Uint8Array) =>
    Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, strFromU8(data)]));

  it('writes a workbook with one part per sheet, money as numbers and text escaped', () => {
    const files = unzip(
      buildXlsx([
        {
          name: 'Expenses',
          columns: [{ header: 'Description' }, { header: 'Amount (₹)' }, { header: 'Count' }],
          rows: [['Beer & <peanuts>', { paise: 95700 }, 2], [null, null, null]],
        },
        { name: 'Expenses', columns: [{ header: 'x' }], rows: [] },
      ]),
    );
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml',
      'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]);
    const sheet = files['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('<t xml:space="preserve">Beer &amp; &lt;peanuts&gt;</t>');
    expect(sheet).toContain('<c r="B2" s="2"><v>957</v></c>');
    expect(sheet).toContain('<c r="C2"><v>2</v></c>');
    expect(sheet).toContain('<autoFilter ref="A1:C3"/>');
    // Two sheets may not share a name.
    expect(files['xl/workbook.xml']).toContain('name="Expenses 2"');
  });

  it.each([
    [0, '1250', 'numFmtId="3" '],
    [2, '12.5', 'numFmtId="4" '],
    [3, '1.25', 'formatCode="#,##0.000"'],
  ])('writes money with %i decimals', (digits, value, format) => {
    const files = unzip(buildXlsx([{ name: 'A', columns: [{ header: 'x' }], rows: [[{ paise: 1250 }]] }], digits));
    expect(files['xl/worksheets/sheet1.xml']).toContain(`<c r="A2" s="2"><v>${value}</v></c>`);
    expect(files['xl/styles.xml']).toContain(format);
  });

  it('names columns past Z and cleans sheet names', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
    expect(safeSheetName('Goa: day [1]/2')).toBe('Goa  day  1  2');
  });
});

describe('buildSheets', () => {
  const expense = (overrides: Partial<ExportJson['expenses'][number]>): ExportJson['expenses'][number] => ({
    id: 'e1', type: 'expense', description: 'Lodge', note: null, date: '2026-12-18', time: null, category: 'drinks',
    location: null, amountPaise: 69982, amountRupees: '699.82', paidBy: 'a', paidByName: 'Kapil', personal: false,
    unconfirmed: false, splits: [{ memberId: 'a', name: 'Kapil', owedPaise: 34991, owedRupees: '349.91' }, { memberId: 'b', name: 'Asha', owedPaise: 34991, owedRupees: '349.91' }],
    parts: null, receipts: [], deleted: null, ...overrides,
  });
  const json = {
    currency: 'INR',
    members: [{ id: 'a', name: 'Kapil', joined: true }, { id: 'b', name: 'Asha', joined: true }],
    balances: [{ memberId: 'a', name: 'Kapil', netPaise: 34991, netRupees: '349.91', position: 'is owed' }],
    expenses: [
      expense({ receipts: ['receipts/2026-12-18-lodge.jpg'] }),
      expense({ id: 'e2', deleted: { at: '2026-12-20T10:00:00.000Z', byName: 'Kapil' } }),
    ],
  } as unknown as ExportJson;

  it('gives each member a share column, flags receipts, and keeps deleted entries out of the totals sheet', () => {
    const [expenses, balances, deleted] = buildSheets(json, null);
    expect(expenses!.columns.map((c) => c.header)).toContain("Asha's share (₹)");
    expect(expenses!.rows).toHaveLength(1);
    const row = expenses!.rows[0]!;
    const col = (header: string) => row[expenses!.columns.findIndex((c) => c.header === header)];
    expect(col('Amount (₹)')).toEqual({ paise: 69982 });
    expect(col("Asha's share (₹)")).toEqual({ paise: 34991 });
    expect(col('Category')).toBe('Drinks');
    expect(col('Has receipt')).toBe('Yes');
    expect(col('Receipt files (in this ZIP)')).toBe('receipts/2026-12-18-lodge.jpg');
    expect(balances!.name).toBe('Balances');
    expect(deleted!.name).toBe('Deleted');
    expect(deleted!.rows[0]!.at(-2)).toBe('Kapil');
  });

  it('names any other currency by its code', () => {
    const headers = buildSheets({ ...json, currency: 'EUR' }, null)[0]!.columns.map((c) => c.header);
    expect(headers).toContain('Amount (EUR)');
    expect(headers).toContain("Asha's share (EUR)");
  });
});

describe('buildTabsJson', () => {
  it('lets anyone follow a settled tab: printed + difference = paid, item by item', () => {
    const tab: ExportTab = {
      id: 't1', name: 'Lodge', createdBy: 'u', status: 'settled', startDate: '2026-12-17', endDate: '2026-12-19',
      paidPaise: 95700, expenseIds: ['e1', 'e2'], createdAt: null, updatedAt: null,
      settledAt: { toDate: () => new Date('2026-12-19T08:00:00.000Z') },
      bills: [{
        id: 'b1', date: '2026-12-18', time: '21:16', label: 'Bar',
        items: [
          { name: 'Mag Numb', category: 'drinks', pricePaise: 66667, qty: 2 },
          { name: 'Masala Peanuts', category: 'snacks', pricePaise: 24500 },
        ],
      }],
    };
    const [out] = buildTabsJson([tab], new Date('2026-12-21T00:00:00.000Z'), 'INR').tabs;
    expect(out!.printedPaise + out!.differencePaise!).toBe(out!.paidPaise);
    expect(out!.differenceRupees).toBe('45.33');
    expect(out!.bills[0]!.paidSharePaise).toBe(95700);
    expect(out!.bills[0]!.items[0]).toMatchObject({ qty: 2, eachRupees: '333.34', paidShareRupees: '699.82', categoryLabel: 'Drinks' });
    expect(out!.settledAt).toBe('2026-12-19T08:00:00.000Z');
  });
});
