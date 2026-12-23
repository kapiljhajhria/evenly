import { categoryInfo } from '@app/shared';
import type { ExportJson } from './json.js';
import type { TabsJson } from './tabsExport.js';
import type { Cell, Sheet } from './xlsx.js';

type ExpenseRow = ExportJson['expenses'][number];

/**
 * The export as spreadsheet tables, built from the same data as the JSON so
 * the two never disagree. Amounts are real numbers (rupees, euros), so a column
 * sums; each member gets a share column, so "what did Asha spend on drinks"
 * is a filter and a SUM. Deleted entries get their own sheet, so they never
 * slip into a total.
 */
export function buildSheets(json: ExportJson, tabs: TabsJson | null): Sheet[] {
  const members = json.members;
  const unit = json.currency === 'INR' ? '₹' : json.currency;
  const expenseColumns = [
    { header: 'Date', width: 11 },
    { header: 'Time', width: 7 },
    { header: 'Description', width: 28 },
    { header: 'Category', width: 14 },
    { header: 'Type', width: 9 },
    { header: `Amount (${unit})`, width: 12 },
    { header: 'Paid by', width: 14 },
    ...members.map((m) => ({ header: `${m.name}'s share (${unit})`, width: 14 })),
    { header: 'Personal', width: 9 },
    { header: 'Unconfirmed', width: 11 },
    { header: 'Has receipt', width: 11 },
    { header: 'Receipt files (in this ZIP)', width: 36 },
    { header: 'Note', width: 40 },
    { header: 'Place', width: 22 },
  ];
  const expenseRow = (e: ExpenseRow): Cell[] => {
    const owed = new Map(e.splits.map((s) => [s.memberId, s.owedPaise]));
    return [
      e.date,
      e.time,
      e.description,
      e.type === 'settlement' ? null : categoryInfo(e.category).label,
      e.type === 'settlement' ? 'Payment' : 'Expense',
      { paise: e.amountPaise },
      e.paidByName,
      ...members.map((m) => (owed.has(m.id) ? { paise: owed.get(m.id)! } : null)),
      e.personal ? 'Yes' : 'No',
      e.unconfirmed ? 'Yes' : 'No',
      e.receipts.length ? 'Yes' : 'No',
      e.receipts.join('\n') || null,
      e.note,
      e.location?.name ?? (e.location ? `${e.location.lat}, ${e.location.lng}` : null),
    ];
  };

  const live = json.expenses.filter((e) => !e.deleted);
  const deleted = json.expenses.filter((e) => e.deleted);
  const sheets: Sheet[] = [
    { name: 'Expenses', columns: expenseColumns, rows: live.map(expenseRow) },
    {
      name: 'Balances',
      columns: [
        { header: 'Member', width: 18 },
        { header: `Net (${unit})`, width: 12 },
        { header: 'Position', width: 10 },
      ],
      rows: json.balances.map((b) => [b.name, { paise: b.netPaise }, b.position]),
    },
  ];

  if (tabs && tabs.tabs.length > 0) {
    sheets.push({
      name: 'Tab items',
      columns: [
        { header: 'Tab', width: 20 },
        { header: 'Tab status', width: 10 },
        { header: 'Date', width: 11 },
        { header: 'Time', width: 7 },
        { header: 'Bill', width: 12 },
        { header: 'Item', width: 26 },
        { header: 'Category', width: 14 },
        { header: 'Qty', width: 6 },
        { header: `Price each (${unit})`, width: 13 },
        { header: `Printed (${unit})`, width: 12 },
        { header: `With tax, as settled (${unit})`, width: 14 },
      ],
      rows: tabs.tabs.flatMap((tab) =>
        tab.bills.flatMap((bill) =>
          bill.items.map((item): Cell[] => [
            tab.name,
            tab.status === 'settled' ? 'Settled' : 'Open',
            bill.date,
            bill.time,
            bill.label || null,
            item.name,
            item.categoryLabel,
            item.qty,
            item.amountPaise === null ? null : { paise: Math.round(item.amountPaise / item.qty) },
            item.amountPaise === null ? null : { paise: item.amountPaise },
            item.paidSharePaise === null ? null : { paise: item.paidSharePaise },
          ]),
        ),
      ),
    });
  }

  if (deleted.length > 0) {
    sheets.push({
      name: 'Deleted',
      columns: [...expenseColumns, { header: 'Deleted by', width: 14 }, { header: 'Deleted at', width: 20 }],
      rows: deleted.map((e) => [...expenseRow(e), e.deleted!.byName, e.deleted!.at]),
    });
  }
  return sheets;
}
