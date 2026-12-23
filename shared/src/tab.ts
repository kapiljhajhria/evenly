/**
 * A tab: a running bill (a hotel restaurant, a bar) paid once at checkout.
 * Each bill from the counter is logged as it comes, item by item, each item
 * with a category and, if known, a price. Settling spreads what you actually
 * paid over the items and writes one expense per day and category, so drinks
 * and food land under their own headings in the group's insights.
 */
import { normalizeCategory } from './category.js';
import { DEFAULT_CURRENCY } from './currency.js';
import { isInt, moneyIn, type Money } from './money.js';
import { assertSplitsValid, computeSplits } from './split.js';
import type { MemberId, Paise, TimestampLike, Uid } from './types.js';

export const MAX_TAB_NAME_LENGTH = 60;
export const MAX_TAB_BILLS = 300;
export const MAX_TAB_BILL_ITEMS = 40;
export const MAX_TAB_ITEM_NAME_LENGTH = 80;
export const MAX_TAB_BILL_LABEL_LENGTH = 40;
/** An expense note's cap (firestore.rules), which a settled expense's item list must fit. */
const MAX_NOTE_LENGTH = 500;
/** What an item is filed under when nothing was picked: most tabs are a restaurant. */
export const DEFAULT_TAB_CATEGORY = 'food';

export const MAX_TAB_ITEM_QTY = 999;

export interface TabItem {
  name: string;
  /** A preset id or custom name, as on an expense. */
  category: string;
  /** The line's amount: quantity × price each. null = unknown; takes a share of whatever is left at settle time. */
  pricePaise: Paise | null;
  /** How many. Absent means one; items saved before quantities existed have none. */
  qty?: number;
}

/** How many of an item, 1 when not stated. */
export const itemQty = (item: Pick<TabItem, 'qty'>): number => item.qty ?? 1;

const QTY_FIRST = /^(\d{1,3})\s*[x×*]\s*(\S.*)$/i;
const QTY_LAST = /^(.*\S)\s*[x×*]\s*(\d{1,3})$/i;

/** "3× Americano", "3 x Americano" or "Americano x3" → 3 and "Americano". Anything else is one. */
export function splitQtyFromName(name: string): { name: string; qty: number } {
  const first = QTY_FIRST.exec(name.trim());
  if (first && Number(first[1]) >= 1) return { name: first[2]!.trim(), qty: Number(first[1]) };
  const last = QTY_LAST.exec(name.trim());
  if (last && Number(last[2]) >= 1) return { name: last[1]!.trim(), qty: Number(last[2]) };
  return { name, qty: 1 };
}

/**
 * Items saved before quantities existed carried the count in their name, and
 * their price was the whole line. Read them as the quantity they meant.
 */
function normalizeItem(item: TabItem): TabItem {
  if (item.qty !== undefined) return item;
  const { name, qty } = splitQtyFromName(item.name);
  return qty > 1 && qty <= MAX_TAB_ITEM_QTY ? { ...item, name, qty } : item;
}

/** One slip from the counter. */
export interface TabBill {
  /** Random, unique within a tab. */
  id: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`, 24-hour, or null. */
  time: string | null;
  /** "Lunch", "Bar", or empty. */
  label: string;
  items: TabItem[];
}

/**
 * Tabs saved before bills existed: one free-text entry per day. Still read
 * (see normalizeTab) and rewritten as bills on the tab's next save.
 */
export interface LegacyTabDay {
  date: string;
  items: string;
  pricePaise: Paise | null;
}

export interface Tab<TS = TimestampLike> {
  name: string;
  createdBy: Uid;
  status: 'open' | 'settled';
  /**
   * The expenses settling wrote, so reopening can take exactly those back.
   * Absent on tabs settled before this was recorded; reopenTab finds theirs
   * by the tab's name and the settle time, which they share exactly.
   */
  expenseIds?: string[];
  /**
   * How it was last settled. Editing a settled tab re-spreads with exactly
   * these; after undoing, settling again starts from them. Absent on tabs
   * settled before this was recorded: read from their expenses instead.
   */
  settle?: TabSettle | null;
  /** Sorted by date, then time. */
  bills: TabBill[];
  /** `YYYY-MM-DD`: check-in, or whenever the tab was started. */
  startDate: string;
  /** `YYYY-MM-DD`: checkout. null while open. */
  endDate: string | null;
  /** What was paid at checkout; null while open. */
  paidPaise: Paise | null;
  createdAt: TS;
  updatedAt: TS;
  settledAt: TS | null;
}

export interface TabSettle {
  paidBy: MemberId;
  /** Each expense is split equally between these. */
  splitWith: MemberId[];
  paidPaise: Paise;
}

/** A tab document as stored: either shape, and fields added later may be absent. */
export type StoredTab<TS = TimestampLike> = Omit<Tab<TS>, 'bills' | 'startDate' | 'endDate'> & {
  bills?: TabBill[];
  days?: LegacyTabDay[];
  startDate?: string | null;
  endDate?: string | null;
};

export class TabError extends Error {
  override name = 'TabError';
}

/**
 * A stored tab in the current shape, whichever shape it was saved in. A
 * legacy day becomes one bill with one item, so it spreads exactly as it did.
 */
export function normalizeTab<TS>(raw: StoredTab<TS>, fallbackStartDate: string): Tab<TS> {
  const { days, ...rest } = raw;
  const bills =
    raw.bills?.map((bill) => ({ ...bill, items: bill.items.map(normalizeItem) })) ??
    (days ?? []).map((day) => ({
      id: `day-${day.date}`,
      date: day.date,
      time: null,
      label: '',
      items: [{ name: day.items, category: DEFAULT_TAB_CATEGORY, pricePaise: day.pricePaise }],
    }));
  return {
    ...rest,
    bills,
    startDate: raw.startDate ?? bills[0]?.date ?? fallbackStartDate,
    endDate: raw.endDate ?? null,
  };
}

const billOrder = (a: TabBill, b: TabBill) =>
  a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time ?? '') < (b.time ?? '') ? -1 : (a.time ?? '') > (b.time ?? '') ? 1 : 0;

/** Add a bill, or replace the one with the same id. Keeps date and time order. */
export function upsertTabBill(bills: readonly TabBill[], bill: TabBill): TabBill[] {
  return [...bills.filter((b) => b.id !== bill.id), bill].sort(billOrder);
}

/** Every item on the tab, in bill order. */
export function tabItems(bills: readonly TabBill[]): { bill: TabBill; item: TabItem }[] {
  return bills.flatMap((bill) => bill.items.map((item) => ({ bill, item })));
}

/** The sum of the prices that are known. */
export function pricedTotal(items: readonly Pick<TabItem, 'pricePaise'>[]): Paise {
  return items.reduce((sum, item) => sum + (item.pricePaise ?? 0), 0);
}

/**
 * A bill as typed, tidied and checked: names trimmed, empty rows dropped,
 * categories normalized. Throws TabError for anything that cannot be stored.
 */
export function cleanTabBill(bill: TabBill, tab: Pick<Tab, 'startDate'>): TabBill {
  if (bill.date < tab.startDate) {
    throw new TabError(`This bill is dated before the tab started. Change the tab's start date first.`);
  }
  const items = bill.items
    .map((item) => ({ ...item, name: item.name.trim() }))
    .filter((item) => item.name || item.pricePaise !== null);
  if (items.length === 0) throw new TabError('Add at least one item.');
  if (items.length > MAX_TAB_BILL_ITEMS) throw new TabError(`A bill holds at most ${MAX_TAB_BILL_ITEMS} items.`);
  return {
    ...bill,
    label: bill.label.trim().slice(0, MAX_TAB_BILL_LABEL_LENGTH),
    items: items.map((item) => {
      if (!item.name) throw new TabError('Every item with a price needs a name.');
      // Refused, not cut: a day logged before items existed holds the whole day's list in one name.
      if (item.name.length > MAX_TAB_ITEM_NAME_LENGTH) {
        throw new TabError(`"${item.name.slice(0, 24)}…" is too long for one item. Split it into separate items.`);
      }
      if (item.pricePaise !== null && (!isInt(item.pricePaise) || item.pricePaise <= 0)) {
        throw new TabError(`The price of ${item.name} must be above zero, or left empty.`);
      }
      const qty = itemQty(item);
      if (!isInt(qty) || qty < 1 || qty > MAX_TAB_ITEM_QTY) {
        throw new TabError(`The quantity of ${item.name} must be a whole number from 1 to ${MAX_TAB_ITEM_QTY}.`);
      }
      let category: string | null;
      try {
        category = normalizeCategory(item.category);
      } catch (err) {
        throw new TabError((err as Error).message);
      }
      return {
        name: item.name,
        category: category ?? DEFAULT_TAB_CATEGORY,
        pricePaise: item.pricePaise,
        // Stored only when it says something, so a single item reads as it always did.
        ...(qty > 1 ? { qty } : {}),
      };
    }),
  };
}

/**
 * Each entry's share of `totalPaise`, in the same order. Always sums exactly
 * to `totalPaise`.
 *
 * Every entry priced: each is scaled by what was paid over what was priced.
 * Bills print prices before tax and service charge (or a discount), which
 * apply to every line alike, so this files each item's real cost under its
 * own category. Unscaled when the two already match.
 *
 * Some unpriced: priced entries keep their price, and the rest is shared
 * equally by the unpriced ones, leftover paise one each to the earliest.
 */
export function spreadTab(totalPaise: Paise, entries: readonly Pick<TabItem, 'pricePaise'>[], money: Money = moneyIn(DEFAULT_CURRENCY)): Paise[] {
  if (!isInt(totalPaise) || totalPaise <= 0) throw new TabError('Enter what you paid.');
  if (entries.length === 0) throw new TabError('Add at least one bill first.');
  if (entries.some((e) => e.pricePaise !== null && (!isInt(e.pricePaise) || e.pricePaise <= 0))) {
    throw new TabError('An item has a price that is not a positive amount.');
  }

  const priced = pricedTotal(entries);
  const unpriced = entries.filter((e) => e.pricePaise === null).length;
  const rest = totalPaise - priced;

  if (unpriced === 0) return scaleTo(totalPaise, entries.map((e) => e.pricePaise!));
  if (rest < 0) {
    throw new TabError(
      `The items you priced add up to ${money.full(priced)}, more than the ${money.full(totalPaise)} you paid.`,
    );
  }
  if (rest < unpriced) {
    throw new TabError(`Only ${money.full(rest)} is left for ${unpriced} items without a price.`);
  }

  const share = Math.floor(rest / unpriced);
  let leftover = rest - share * unpriced;
  return entries.map((e) => {
    if (e.pricePaise !== null) return e.pricePaise;
    if (leftover === 0) return share;
    leftover -= 1;
    return share + 1;
  });
}

/**
 * `weights` scaled to sum exactly to `total`: each floored, then the paise
 * lost to rounding go one each to the largest remainders (earliest on a tie).
 */
function scaleTo(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w * total) / sum);
  const out = exact.map(Math.floor);
  let leftover = total - out.reduce((a, b) => a + b, 0);
  const byRemainder = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of byRemainder) {
    if (leftover === 0) break;
    out[i]! += 1;
    leftover -= 1;
  }
  return out;
}

/**
 * Where a paid total went: what the bills printed, and the difference spread
 * on top (tax and charges) or taken off (a discount). The pieces always add
 * up to what was paid, so anyone checking the tab can follow the sum.
 */
export interface TabBreakdown {
  /** The known item prices, as printed. */
  printedPaise: Paise;
  /** Items with no price, which shared the rest. */
  unpricedCount: number;
  paidPaise: Paise;
  /** paid − printed: tax and charges when positive, a discount when negative. */
  differencePaise: Paise;
  /** Each item's share of what was paid, in tabItems order. null if the paid total no longer spreads. */
  shares: Paise[] | null;
}

export function tabBreakdown(bills: readonly TabBill[], paidPaise: Paise): TabBreakdown {
  const items = tabItems(bills).map((e) => e.item);
  const printedPaise = pricedTotal(items);
  let shares: Paise[] | null;
  try {
    shares = spreadTab(paidPaise, items);
  } catch {
    shares = null;
  }
  return {
    printedPaise,
    unpricedCount: items.filter((i) => i.pricePaise === null).length,
    paidPaise,
    differencePaise: paidPaise - printedPaise,
    shares,
  };
}

/** One expense a settled tab writes. */
export interface TabExpense {
  date: string;
  category: string;
  amountPaise: Paise;
  /** What went into it, for the expense's note. */
  note: string;
}

/**
 * What settling writes: the paid total spread over every item, then one
 * expense per day and category. In date order, categories in first-seen order.
 */
export function tabExpenses(totalPaise: Paise, bills: readonly TabBill[], money: Money = moneyIn(DEFAULT_CURRENCY)): TabExpense[] {
  const entries = tabItems(bills);
  const amounts = spreadTab(totalPaise, entries.map((e) => e.item), money);
  const groups = new Map<
    string,
    { date: string; category: string; amountPaise: number; printedPaise: number; allPriced: boolean; lines: string[] }
  >();
  entries.forEach(({ bill, item }, i) => {
    const key = `${bill.date}\u0000${item.category}`;
    const group = groups.get(key) ??
      { date: bill.date, category: item.category, amountPaise: 0, printedPaise: 0, allPriced: true, lines: [] };
    group.amountPaise += amounts[i]!;
    group.printedPaise += item.pricePaise ?? 0;
    group.allPriced &&= item.pricePaise !== null;
    const price = item.pricePaise !== null ? ` ${money.full(item.pricePaise)}` : '';
    const qty = itemQty(item) > 1 ? `${itemQty(item)}× ` : '';
    group.lines.push(`${bill.label ? `${bill.label}: ` : ''}${qty}${item.name}${price}`);
    groups.set(key, group);
  });
  return [...groups.values()]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(({ lines, printedPaise, allPriced, ...rest }) => {
      // Say what the amount holds beyond the printed prices, so the expense explains itself.
      const diff = rest.amountPaise - printedPaise;
      const footer = !allPriced
        ? `Includes a share of the tab's unpriced items and charges.`
        : diff > 0
          ? `Includes ${money.full(diff)} tax and charges.`
          : diff < 0
            ? `Includes ${money.full(-diff)} off as a discount.`
            : null;
      return { ...rest, note: fitNote(lines, footer) };
    });
}

/** One item under any spelling: case and spacing make no difference. */
export const tabItemKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Something ordered more than once on a tab. */
export interface TabRepeat {
  /** tabItemKey of its name. */
  key: string;
  /** The latest spelling and category. */
  name: string;
  category: string;
  /** How many in all, over every bill. */
  qty: number;
  /** Bills and days it appears on. */
  bills: number;
  days: number;
  amountPaise: Paise;
  /** How many of `qty` were logged without a price. */
  unpricedQty: number;
  /** The printed price of one, lowest and highest; null if it was never priced. */
  minUnitPaise: Paise | null;
  maxUnitPaise: Paise | null;
}

/**
 * Everything ordered more than once, most ordered first (the costlier first on
 * a tie). Three beers on one bill count, as do one each on three days.
 * Amounts are the printed prices, or `shares` of what was paid when given:
 * one per item in tabItems order, as tabBreakdown returns them.
 */
export function tabRepeats(bills: readonly TabBill[], shares: readonly Paise[] | null = null): TabRepeat[] {
  const seen = new Map<string, Omit<TabRepeat, 'bills' | 'days'> & { billIds: Set<string>; dates: Set<string> }>();
  tabItems(bills).forEach(({ bill, item }, i) => {
    // A day logged before items existed is a whole list in one name, not one item.
    if (!item.name || item.name.length > MAX_TAB_ITEM_NAME_LENGTH) return;
    const key = tabItemKey(item.name);
    const qty = itemQty(item);
    const unit = item.pricePaise !== null ? Math.round(item.pricePaise / qty) : null;
    const prev = seen.get(key);
    seen.set(key, {
      key,
      // Bills are in date order, so the last one seen is the latest.
      name: item.name,
      category: item.category,
      qty: (prev?.qty ?? 0) + qty,
      amountPaise: (prev?.amountPaise ?? 0) + (shares?.[i] ?? item.pricePaise ?? 0),
      unpricedQty: (prev?.unpricedQty ?? 0) + (unit === null ? qty : 0),
      minUnitPaise: unit === null ? (prev?.minUnitPaise ?? null) : Math.min(unit, prev?.minUnitPaise ?? unit),
      maxUnitPaise: unit === null ? (prev?.maxUnitPaise ?? null) : Math.max(unit, prev?.maxUnitPaise ?? unit),
      billIds: (prev?.billIds ?? new Set<string>()).add(bill.id),
      dates: (prev?.dates ?? new Set<string>()).add(bill.date),
    });
  });
  return [...seen.values()]
    .filter((r) => r.qty > 1)
    .sort((a, b) => b.qty - a.qty || b.amountPaise - a.amountPaise)
    .map(({ billIds, dates, ...r }) => ({ ...r, bills: billIds.size, days: dates.size }));
}

/** Something ordered before, offered again so a daily coffee is one tap. */
export interface TabSuggestion {
  name: string;
  category: string;
  /** Price of one, from the latest time it was priced; null if it never was. */
  unitPaise: Paise | null;
  /** Times it was logged. */
  count: number;
}

/**
 * Items already logged, most ordered first (latest first on a tie). Names
 * match ignoring case and spacing; the latest spelling, category and price
 * win, so a menu price change carries forward.
 */
export function tabSuggestions(bills: readonly TabBill[], limit = 50): TabSuggestion[] {
  const seen = new Map<string, TabSuggestion & { latest: string }>();
  for (const { bill, item } of tabItems(bills)) {
    // A day logged before items existed is a whole list in one name: nothing to offer again.
    if (!item.name || item.name.length > MAX_TAB_ITEM_NAME_LENGTH) continue;
    const key = tabItemKey(item.name);
    const when = `${bill.date} ${bill.time ?? ''}`;
    const prev = seen.get(key);
    const newer = !prev || when >= prev.latest;
    const unitPaise = item.pricePaise !== null ? Math.round(item.pricePaise / itemQty(item)) : null;
    seen.set(key, {
      name: newer ? item.name : prev.name,
      category: newer ? item.category : prev.category,
      unitPaise: newer && unitPaise !== null ? unitPaise : (prev?.unitPaise ?? unitPaise),
      count: (prev?.count ?? 0) + 1,
      latest: newer ? when : prev.latest,
    });
  }
  return [...seen.values()]
    .sort((a, b) => b.count - a.count || (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0))
    .slice(0, limit)
    .map(({ latest: _latest, ...s }) => s);
}

/**
 * The stored fields of one expense a tab writes, minus the timestamps the
 * caller adds (serverTimestamp in the app, FieldValue on the server). One
 * builder for both, so settling and editing a settled tab cannot drift apart.
 */
export function tabExpenseFields(args: {
  tabId: string;
  tabName: string;
  expense: TabExpense;
  settle: Pick<TabSettle, 'paidBy' | 'splitWith'>;
  createdBy: Uid;
}) {
  const { expense, settle } = args;
  const splits = computeSplits(
    expense.amountPaise,
    'equal',
    settle.splitWith.map((memberId) => ({ memberId, input: 1 })),
  );
  assertSplitsValid(expense.amountPaise, splits);
  return {
    type: 'expense' as const,
    description: args.tabName.trim(),
    note: expense.note || null,
    date: expense.date,
    time: null,
    location: null,
    amountPaise: expense.amountPaise,
    paidBy: settle.paidBy,
    createdBy: args.createdBy,
    splitType: 'equal' as const,
    splits,
    receiptStatus: 'none' as const,
    receiptPath: null,
    category: expense.category,
    tabId: args.tabId,
  };
}

/** One expense a settled tab already wrote, as far as re-spreading needs it. */
export interface ExistingTabExpense {
  id: string;
  date: string;
  category: string | null;
  amountPaise: Paise;
  note: string | null;
}

export interface TabResettlePlan {
  /** Same day and category as before: changed in place, keeping its id, comments and receipts. */
  update: { id: string; expense: TabExpense; changed: boolean }[];
  /** A day and category the tab did not have before. */
  create: TabExpense[];
  /** A day and category the tab no longer has: soft-deleted. */
  remove: string[];
}

/**
 * How to bring a settled tab's expenses in line with its edited bills,
 * changing as little as possible. An expense is matched by its day and
 * category, which is what makes it that expense; a second one with the same
 * pair (only possible if someone edited one by hand before tabs were locked)
 * is removed.
 */
export function planTabResettle(existing: readonly ExistingTabExpense[], next: readonly TabExpense[]): TabResettlePlan {
  const byKey = new Map<string, ExistingTabExpense>();
  const remove: string[] = [];
  for (const old of existing) {
    const key = `${old.date}\u0000${old.category ?? ''}`;
    if (byKey.has(key)) remove.push(old.id);
    else byKey.set(key, old);
  }
  const update: TabResettlePlan['update'] = [];
  const create: TabExpense[] = [];
  for (const expense of next) {
    const key = `${expense.date}\u0000${expense.category}`;
    const old = byKey.get(key);
    if (!old) {
      create.push(expense);
      continue;
    }
    byKey.delete(key);
    update.push({ id: old.id, expense, changed: old.amountPaise !== expense.amountPaise || (old.note ?? '') !== expense.note });
  }
  remove.push(...[...byKey.values()].map((old) => old.id));
  return { update, create, remove };
}

/** The item lines, cut short if needed so the footer always fits. */
function fitNote(lines: string[], footer: string | null): string {
  const tail = footer ? `\n${footer}` : '';
  const room = MAX_NOTE_LENGTH - tail.length;
  const body = lines.join('\n');
  return (body.length <= room ? body : `${body.slice(0, room - 1)}…`) + tail;
}

/**
 * How a tab was settled: stored on newer tabs, read back from its expenses
 * on tabs settled before it was. null when neither tells.
 */
export function settleOf(
  tab: Pick<Tab<unknown>, 'settle' | 'paidPaise'>,
  expenses: readonly { paidBy: MemberId; splits: readonly { memberId: MemberId }[] }[],
): TabSettle | null {
  if (tab.settle) return tab.settle;
  const sample = expenses[0];
  if (!sample || tab.paidPaise === null) return null;
  return { paidBy: sample.paidBy, splitWith: sample.splits.map((s) => s.memberId), paidPaise: tab.paidPaise };
}

/**
 * Who may change a settled tab — edit its bills or undo the settle — since
 * either changes its expenses: the group creator, the payer, or while the
 * payer's slot is unclaimed, whoever recorded every one of those expenses.
 * The server enforces it; the app uses the same rule to show the controls.
 */
export function mayManageSettledTab(args: {
  uid: Uid;
  groupCreatedBy: Uid;
  /** The payer's account; null while their slot is unclaimed. */
  payerUid: Uid | null;
  /** createdBy of each of the tab's expenses, deleted ones included. */
  recordedBy: readonly Uid[];
}): boolean {
  if (args.groupCreatedBy === args.uid) return true;
  if (args.payerUid !== null) return args.payerUid === args.uid;
  return args.recordedBy.length > 0 && args.recordedBy.every((u) => u === args.uid);
}
