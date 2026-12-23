import type { BalanceMap, Expense } from '@app/shared';
import type { DateFormat } from '@app/shared';
import {
  categoryInfo,
  computeInsights,
  DEFAULT_DISPLAY_DATE_FORMAT,
  explainSettlement,
  MAX_EXPLAINED_SHORTCUTS,
  formatDate,
  formatDateTimeOf,
  moneyIn,
  formatTime,
  isPersonal,
  netFor,
  pairwiseDebts,
  paymentPlan,
  receiptFilePaths,
  sharePercent,
  usableParts,
} from '@app/shared';

import type { LedgerTag } from './tags.js';
import { partLabel, shortcutSentence } from '../group/settleWords.js';

/**
 * Everything the PDF says, worked out without jsPDF or the DOM so it can be
 * tested. `pdf.ts` only lays this out.
 */

export type ExportExpense = Pick<
  Expense<unknown>,
  'type' | 'description' | 'note' | 'date' | 'time' | 'amountPaise' | 'paidBy' | 'splits' | 'receiptPath' | 'parts' | 'unconfirmed' | 'deletedBy'
> &
  Partial<Pick<Expense<unknown>, 'receiptStatus' | 'receipts' | 'category' | 'location'>> & {
  id: string;
  /** Set when soft-deleted. Millis, so the model stays free of Timestamp. */
  deletedAtMs?: number | null;
};

export interface ExportInput {
  groupName: string;
  /** The group's ISO 4217 code. */
  currency: string;
  closed: boolean;
  /** `uid` lets the export name who deleted an entry. */
  members: { id: string; name: string; uid?: string | null }[];
  balances: BalanceMap;
  /**
   * Sorted here by date and time; entries that tie on both keep the order
   * given, so pass them oldest-recorded first.
   */
  expenses: ExportExpense[];
  generatedAt: Date;
  /** The exporting person's display setting; the list's default otherwise. */
  dateFormat?: DateFormat;
  /** True when the PDF has a font with currency signs (see pdfMoney). */
  currencySigns?: boolean;
  /** The exporter's slot: adds a "Your insights" section. Null when they have none. */
  myMemberId?: string | null;
  /** The group's "fewest payments" setting. Off or absent: the direct debts are the transfers. */
  simplifyDebts?: boolean;
  /**
   * "My view": `expenses` already holds only this member's entries (pdf.ts
   * filters them); the model then keeps only their balance and payments and
   * drops the group-wide insights. Null for the whole group.
   */
  viewMemberId?: string | null;
}

/**
 * One insights section: the same figures as the in-app Insights page, as
 * tables. Category names only — the PDF font has no emoji.
 */
export interface InsightsSection {
  heading: string;
  /** One line under the heading: total, count, date range, average. */
  summary: string;
  /** [category, amount, share of total]. Largest first, uncategorized last. */
  categoryRows: [string, string, string][];
  /** Category key per categoryRows row, for its colour. */
  categoryKeys: string[];
  /** [member, share, paid]. Group section only; empty otherwise. */
  memberRows: [string, string, string][];
  /** [date, amount, expenses, categories]. Oldest first. */
  dayRows: [string, string, string, string][];
}

export interface ExportReceipt {
  expenseId: string;
  path: string;
  caption: string;
  /**
   * `2026-08-22 Hotel Rs 12000.00` — the original file's name in the ZIP,
   * before the extension. ` - 2 of 3` added when the entry has several.
   */
  fileStem: string;
}

export interface ExportModel {
  title: string;
  subtitle: string;
  totals: { spentPaise: number; expenseCount: number; settlementCount: number; personalPaise: number };
  /** [member, position]. */
  balanceRows: [string, string][];
  /** [from, to, amount]. Empty once everyone is settled. */
  transferRows: [string, string, string][];
  /**
   * Per transferRows row: how that payment adds up, one line per part
   * ("Rs 4,223.75 own debt to Kapil"). Empty strings when nothing was re-routed.
   */
  transferNotes: string[];
  /**
   * [from, to, amount]: what each member owes each other directly, from the
   * expenses. Only filled when the transfers re-route some of it — otherwise
   * the transfers already say the same thing.
   */
  directRows: [string, string, string][];
  /** One sentence per shortcut that turns the direct debts into the transfers. */
  shortcutLines: string[];
  /** Under the transfers when fewest payments is on but the steps are too many to list. */
  planNote: string | null;
  /**
   * [date, description, paid by, amount, split]. Oldest first. For a payment
   * made in several transfers, the split column lists the transfers.
   */
  ledgerRows: [string, string, string, string, string][];
  /** Tags drawn under each ledger row's description: personal, category, not confirmed. */
  ledgerTags: LedgerTag[][];
  /** Same order as the ledger, then as attached. Appended at the end, one per page. */
  receipts: ExportReceipt[];
  /** [date, description, amount, deleted by + when]. Not counted anywhere. */
  deletedRows: [string, string, string, string][];
  /** Null when nothing has been spent yet. */
  groupInsights: InsightsSection | null;
  /** The exporter's own share; null when they are not a member or had no share. */
  myInsights: InsightsSection | null;
}

/** Latin and Cyrillic letters, and every currency sign: what the embedded Noto Sans subset can draw. */
const DRAWABLE = /^[\x20-\x7e\u00a1-\u017f\u0400-\u045f\u20a0-\u20bf]*$/;

/**
 * Amounts in the PDF. With the embedded Noto Sans font (the normal case) they
 * read "₹1,234.50" or "12,50 €" like the app. Without it — the font could not
 * be loaded — jsPDF falls back to Helvetica, which has no ₹ glyph, so they
 * read "Rs 1,234.50" instead of printing a stray character. A currency whose
 * sign the font lacks (Arabic script, say) is named by its code.
 */
export function pdfMoney(paise: number, currency: string, currencySigns = false): string {
  // Non-breaking and narrow spaces, and the marks that order right-to-left text.
  const text = moneyIn(currency).full(paise).replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u200e\u200f\u061c]/g, '');
  if (currencySigns && DRAWABLE.test(text)) return text;
  return currency === 'INR' ? text.replace('₹', 'Rs ') : namedMoney(paise, currency);
}

/** "Rs 12000.00", "EUR 12.50": plain enough for a file name. */
const namedMoney = (paise: number, currency: string): string =>
  `${currency === 'INR' ? 'Rs' : currency} ${moneyIn(currency).plain(paise)}`;

/** Same format as the exporter sees in the app, so PDF and screen agree. */
export const pdfDate = (date: string, format: DateFormat = DEFAULT_DISPLAY_DATE_FORMAT): string =>
  formatDate(date, format);

/** Ledger order: date, then time where it was recorded. Stable otherwise. */
function chronological(expenses: ExportExpense[]): ExportExpense[] {
  return expenses
    .map((expense, index) => ({ expense, index }))
    .sort(
      (a, b) =>
        a.expense.date.localeCompare(b.expense.date) ||
        (a.expense.time ?? '').localeCompare(b.expense.time ?? '') ||
        a.index - b.index,
    )
    .map(({ expense }) => expense);
}

function transferLines(expense: ExportExpense, money: (paise: number) => string): string {
  const parts = usableParts(expense);
  if (!parts) return '—';
  const lines = parts.map((part, i) => `${i + 1}. ${money(part.amountPaise)}${part.note ? ` ${part.note}` : ''}`);
  return [`${parts.length} transfers:`, ...lines].join('\n');
}

function insightsSection(
  input: ExportInput,
  memberId: string | null,
  heading: string,
  money: (paise: number) => string,
  nameOf: (memberId: string) => string,
  dateFormat: DateFormat,
): InsightsSection | null {
  const expenses = input.expenses.filter((e) => !e.deletedBy && !e.deletedAtMs);
  const insights = computeInsights(expenses, input.members.map((m) => m.id), { memberId });
  if (insights.count === 0) return null;

  const percent = (paise: number) => sharePercent(paise, insights.totalPaise);
  const range =
    insights.firstDate === insights.lastDate
      ? `on ${pdfDate(insights.firstDate!, dateFormat)}`
      : `${pdfDate(insights.firstDate!, dateFormat)} – ${pdfDate(insights.lastDate!, dateFormat)} (${insights.spanDays} days)`;
  const perDay =
    insights.spanDays > 1 ? ` · ${money(Math.round(insights.totalPaise / insights.spanDays))} a day on average` : '';
  const what = memberId === null ? 'Spent' : 'Share';
  const paid = memberId === null ? '' : ` · paid ${money(insights.paidPaise)}`;

  return {
    heading,
    summary: `${what} ${money(insights.totalPaise)}${paid} · ${insights.count} expense${insights.count === 1 ? '' : 's'} ${range}${perDay}`,
    categoryRows: insights.categories.map((c) => [c.label, money(c.paise), percent(c.paise)]),
    categoryKeys: insights.categories.map((c) => c.key),
    memberRows:
      memberId === null
        ? insights.members
            .filter((m) => m.sharePaise > 0 || m.paidPaise > 0)
            .map((m) => [nameOf(m.memberId), money(m.sharePaise), money(m.paidPaise)])
        : [],
    dayRows: insights.days.map((d) => [
      pdfDate(d.date, dateFormat),
      money(d.paise),
      String(d.count),
      d.byCategory.map((c) => c.label).join(', '),
    ]),
  };
}

export function buildExport(input: ExportInput): ExportModel {
  const dateFormat = input.dateFormat ?? DEFAULT_DISPLAY_DATE_FORMAT;
  const money = (paise: number) => pdfMoney(paise, input.currency, input.currencySigns);
  const names = new Map(input.members.map((m) => [m.id, m.name]));
  const nameOf = (memberId: string): string => names.get(memberId) ?? 'Removed member';
  const view = input.viewMemberId && names.has(input.viewMemberId) ? input.viewMemberId : null;
  const involvesView = (t: { from: string; to: string }): boolean => view === null || t.from === view || t.to === view;
  const nameOfUid = (uid: string | null | undefined): string =>
    input.members.find((m) => m.uid && m.uid === uid)?.name ?? 'Someone';
  const isGone = (expense: ExportExpense) => Boolean(expense.deletedBy) || Boolean(expense.deletedAtMs);
  const all = chronological(input.expenses);
  // Deleted entries are out of every total and every receipt page; they are
  // listed separately so the record still shows what was removed.
  const expenses = all.filter((expense) => !isGone(expense));
  const deletedRows: ExportModel['deletedRows'] = all.filter(isGone).map((expense) => [
    pdfDate(expense.date, dateFormat),
    expense.type === 'settlement'
      ? `${nameOf(expense.paidBy)} paid ${nameOf(expense.splits[0]?.memberId ?? '')} (settlement)`
      : expense.description,
    money(expense.amountPaise),
    `${nameOfUid(expense.deletedBy)}${
      expense.deletedAtMs ? `, ${formatDateTimeOf(new Date(expense.deletedAtMs), dateFormat)}` : ''
    }`,
  ]);

  const ledgerRows: ExportModel['ledgerRows'] = [];
  const ledgerTags: ExportModel['ledgerTags'] = [];
  let personalPaise = 0;
  const receipts: ExportReceipt[] = [];
  let spentPaise = 0;
  let settlementCount = 0;

  for (const expense of expenses) {
    const isSettlement = expense.type === 'settlement';
    const payer = nameOf(expense.paidBy);
    const description =
      (isSettlement
        ? `${payer} paid ${nameOf(expense.splits[0]?.memberId ?? '')} (settlement)`
        : expense.description) + (expense.unconfirmed ? ' [NOT CONFIRMED]' : '');
    // The ledger shows the flag as a tag; captions and file names keep it in words.
    const plain = isSettlement
      ? `${payer} paid ${nameOf(expense.splits[0]?.memberId ?? '')} (settlement)`
      : expense.description;
    const category = isSettlement ? null : categoryInfo(expense.category);
    const personal = isPersonal(expense);
    if (personal) personalPaise += expense.amountPaise;
    const tags: LedgerTag[] = [];
    if (personal) tags.push({ kind: 'personal', label: `Personal · just ${payer}` });
    if (category?.value) tags.push({ kind: 'category', key: category.key, label: category.label });
    if (expense.unconfirmed) tags.push({ kind: 'unconfirmed', label: 'Not confirmed' });
    ledgerTags.push(tags);
    const time = formatTime(expense.time);
    const when = time ? `${pdfDate(expense.date, dateFormat)}\n${time}` : pdfDate(expense.date, dateFormat);

    if (isSettlement) settlementCount += 1;
    else spentPaise += expense.amountPaise;

    ledgerRows.push([
      when,
      expense.note ? `${plain}\n${expense.note}` : plain,
      payer,
      money(expense.amountPaise),
      isSettlement
        ? transferLines(expense, money)
        : expense.splits.map((s) => `${nameOf(s.memberId)} ${money(s.owedPaise)}`).join('\n'),
    ]);

    const files = receiptFilePaths(expense);
    for (const [index, path] of files.entries()) {
      const nth = files.length > 1 ? ` - ${index + 1} of ${files.length}` : '';
      receipts.push({
        expenseId: expense.id,
        path,
        caption:
          `${pdfDate(expense.date, dateFormat)} · ${description} · ${money(expense.amountPaise)} · paid by ${payer}` +
          (files.length > 1 ? ` · file ${index + 1} of ${files.length}` : ''),
        // ISO date first, so the files sort by date in any file manager.
        fileStem: `${expense.date} ${description} ${namedMoney(expense.amountPaise, input.currency)}${nth}`,
      });
    }
  }

  const balanceRows: ExportModel['balanceRows'] = input.members.filter((m) => view === null || m.id === view).map((member) => {
    const net = netFor(input.balances, member.id);
    const position = net > 0 ? `is owed ${money(net)}` : net < 0 ? `owes ${money(-net)}` : 'settled up';
    return [member.name, position];
  });

  // Direct debts by default; the re-routed fewest-payments plan only when the
  // group has that on.
  const debts = pairwiseDebts(expenses);
  const simplify = input.simplifyDebts === true;
  // In "my view" only this person's payments; the step explanation needs
  // the whole plan, so it is simply not offered there.
  const plan = paymentPlan({ balances: input.balances, debts, simplify }).filter(involvesView);
  const transferRows: ExportModel['transferRows'] = plan.map((t) => [
    nameOf(t.from),
    nameOf(t.to),
    money(t.amountPaise),
  ]);

  // Spell out any middle step the plan skips, so a payment to someone the
  // payer never owed directly is explained on the page.
  const explained = simplify && view === null ? explainSettlement(debts, plan) : null;
  const namer = { name: nameOf, me: null };
  const rerouted =
    explained !== null && explained.shortcuts.length > 0 && explained.shortcuts.length <= MAX_EXPLAINED_SHORTCUTS;
  const planNote =
    simplify && plan.length > 0 && !rerouted && (explained === null || explained.shortcuts.length > 0)
      ? 'Fewest payments is on for this group: a payment may go to someone the payer did not owe directly. Everyone still ends up exactly even.'
      : null;
  const directRows: ExportModel['directRows'] = rerouted
    ? debts.map((d) => [nameOf(d.from), nameOf(d.to), money(d.amountPaise)])
    : [];
  const shortcutLines = rerouted ? explained.shortcuts.map((sc) => shortcutSentence(namer, sc, money)) : [];
  const transferNotes = plan.map((_, i) => {
    const t = explained?.transfers[i];
    if (!rerouted || !t || t.parts.length === 0) return '';
    return t.parts
      .map((part, j) => {
        const sign = j > 0 ? (part.amountPaise < 0 ? '- ' : '+ ') : '';
        const label = partLabel(namer, t.from, t.to, part);
        // "Own debt…", "Owed to…", "Paid to…" read on after the amount; names keep their capital.
        const text = /^(Own|Owed|Paid) /.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
        return `${sign}${money(Math.abs(part.amountPaise))} ${text}`;
      })
      .join('\n');
  });

  return {
    title: view === null ? input.groupName : `${input.groupName} — ${nameOf(view)}'s view`,
    subtitle: `${input.closed ? 'Closed group' : 'Active group'} · exported ${formatDateTimeOf(input.generatedAt, dateFormat)}`,
    totals: { spentPaise, expenseCount: expenses.length - settlementCount, settlementCount, personalPaise },
    balanceRows,
    transferRows,
    transferNotes,
    directRows,
    shortcutLines,
    planNote,
    ledgerRows,
    ledgerTags,
    receipts,
    deletedRows,
    groupInsights: view === null ? insightsSection(input, null, 'Group insights', money, nameOf, dateFormat) : null,
    myInsights:
      input.myMemberId && names.has(input.myMemberId)
        ? insightsSection(input, input.myMemberId, `Your insights — ${nameOf(input.myMemberId)}`, money, nameOf, dateFormat)
        : null,
  };
}

/** `evenly-goa-trip-2026-10-10.pdf`. */
export function exportFileName(groupName: string, at: Date): string {
  const slug =
    groupName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'group';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `evenly-${slug}-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}.pdf`;
}

/** Characters no common file system accepts in a name, plus control characters. */
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]+/g;

/**
 * Unique, safe names for the receipts in the ZIP: `receipts/<stem>.<ext>`,
 * with " (2)", " (3)"… for the same expense name and amount on the same day.
 * The extension comes from the stored file, so a PDF bill stays a .pdf.
 */
export function zipEntryNames(receipts: Pick<ExportReceipt, 'path' | 'fileStem'>[]): string[] {
  const used = new Set<string>();
  return receipts.map(({ path, fileStem }) => {
    const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? 'bin';
    const stem = fileStem.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim() || 'receipt';
    let name = `receipts/${stem}.${ext}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `receipts/${stem} (${n}).${ext}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** `evenly-goa-trip-2026-10-10.zip`, matching the PDF's name. */
export const zipFileName = (groupName: string, at: Date): string => exportFileName(groupName, at).replace(/\.pdf$/, '.zip');
