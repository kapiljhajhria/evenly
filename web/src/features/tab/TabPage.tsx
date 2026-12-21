import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { Expense, WithId } from '@app/shared';
import {
  categoryInfo, cleanTabBill, mayManageSettledTab, settleOf, DEFAULT_TAB_CATEGORY, formatDate, formatPaise, formatTime, itemQty, localDateString,
  MAX_TAB_BILL_ITEMS, MAX_TAB_BILL_LABEL_LENGTH, MAX_TAB_BILLS, MAX_TAB_ITEM_NAME_LENGTH, MAX_TAB_ITEM_QTY,
  paiseToDecimalString, parseRupeesToPaise, PRESET_CATEGORIES, pricedTotal, splitQtyFromName, tabBreakdown, tabExpenses, tabItems,
  tabSuggestions, upsertTabBill, type TabBill, type TabItem, type TabSuggestion,
} from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useAllExpenses } from '../../hooks/useExpenses.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Button, Card, ErrorNote, Field, FullPageSpinner, Input } from '../../components/ui.js';
import {
  deleteTab, reopenTab, saveTabBills, saveTabStartDate, settleTab, updateSettledTab, useTabs, type TabWithId,
} from './api.js';
import { tabDates } from './tabDates.js';
import { RecheckView } from './Recheck.js';

const BOX = 'w-full rounded-xl border-0 bg-white p-3 text-base ring-1 ring-slate-300/80 outline-none placeholder:text-slate-400 transition hover:ring-slate-400 focus:ring-2 focus:ring-brand-600';
const SELECT = `min-h-11 ${BOX} py-0`;

/** A settled tab's expenses, deleted ones included: by the ids it stored, or for older tabs by its name and settle time. */
function expensesOfTab(tab: TabWithId, expenses: readonly WithId<Expense<Timestamp>>[]): WithId<Expense<Timestamp>>[] {
  if (tab.expenseIds) {
    const ids = new Set(tab.expenseIds);
    return expenses.filter((e) => ids.has(e.id));
  }
  const settledAt = tab.settledAt?.toMillis();
  if (settledAt === undefined) return [];
  return expenses.filter((e) => e.description === tab.name && e.createdAt?.toMillis() === settledAt);
}

export function TabPage() {
  const { id: groupId, tabId } = useParams<{ id: string; tabId: string }>();
  const { user } = useAuth();
  const { group, loading } = useGroup(groupId);
  const { tabs, loading: tabsLoading } = useTabs(groupId);
  const { members } = useMembers(groupId);
  // A settled tab's controls depend on its expenses (who paid, who recorded them), as on the server.
  const settledTab = tabs.find((t) => t.id === tabId && t.status === 'settled');
  const { expenses: groupExpenses, loading: expensesLoading } = useAllExpenses(settledTab ? groupId : undefined);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<'log' | 'recheck'>('log');
  const [addingMissed, setAddingMissed] = useState(false);
  // From every tab in the group, already in memory and kept live by the listener: the same café
  // across two tabs still offers its menu, and a bill a friend adds shows up as a suggestion at once.
  const suggestions = useMemo(() => tabSuggestions(tabs.flatMap((t) => t.bills)), [tabs]);

  if (loading || tabsLoading) return <FullPageSpinner />;
  const tab = tabs.find((t) => t.id === tabId);
  if (!group || !groupId || !user) return null;
  if (!tab) {
    return (
      <AppShell title="Tab" back={`/group/${groupId}/tabs`}>
        <ErrorNote>This tab no longer exists.</ErrorNote>
      </AppShell>
    );
  }

  const open = tab.status === 'open' && group.status === 'active';
  // A settled tab's bills are its expenses, so editing them or undoing the settle is offered only to
  // those the server lets do it (mayManageSettledTab), and only once those expenses are found.
  const own = tab.status === 'settled' && !expensesLoading ? expensesOfTab(tab, groupExpenses) : [];
  const settle = own.length > 0 ? settleOf(tab, own) : null;
  const mayManageSettled =
    group.status === 'active' &&
    settle !== null &&
    mayManageSettledTab({
      uid: user.uid,
      groupCreatedBy: group.createdBy,
      payerUid: members.find((m) => m.id === settle.paidBy)?.uid ?? null,
      recordedBy: own.map((e) => e.createdBy),
    });
  const editable = open || mayManageSettled;
  // Open: the bills are just the tab. Settled: the server re-spreads what was paid into its expenses.
  const save = async (bills: TabBill[]) => {
    if (tab.status === 'open') await saveTabBills(groupId, tab.id, bills);
    else await updateSettledTab({ groupId, tabId: tab.id, bills });
  };
  const editing = tab.bills.find((b) => b.id === editingId) ?? null;
  // Opens in the bill's own place in the list, so fixing a line never means scrolling to the top and back.
  const editor = editing && (
    <BillForm
      key={editing.id}
      tab={tab}
      bill={editing}
      suggestions={suggestions}
      save={save}
      onDone={() => setEditingId(null)}
    />
  );
  const newBill = (onDone?: () => void) => (
    <BillForm tab={tab} bill={null} suggestions={suggestions} save={save} onDone={onDone} />
  );
  const addMissed = addingMissed ? (
    newBill(() => setAddingMissed(false))
  ) : (
    <Button variant="secondary" onClick={() => setAddingMissed(true)} className="w-full">
      Add a slip that’s missing
    </Button>
  );
  const switchTo = (next: 'log' | 'recheck') => {
    setMode(next);
    setEditingId(null);
    setAddingMissed(false);
  };

  return (
    <AppShell title={tab.name} back={`/group/${groupId}/tabs`}>
      <Summary groupId={groupId} tab={tab} open={open} canReopen={mayManageSettled} />
      {tab.status === 'settled' && group.status === 'active' && !expensesLoading && !mayManageSettled && (
        <p className="text-xs text-slate-500">
          {settle
            ? `Only ${members.find((m) => m.id === settle.paidBy)?.name ?? 'the person who paid'} or the group creator can change this tab now that it is settled.`
            : 'This tab’s expenses could not be found, so it can no longer be changed here.'}
        </p>
      )}

      {tab.bills.length > 0 && (
        <div role="tablist" aria-label="View" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {(['log', 'recheck'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchTo(m)}
              className="min-h-11 rounded-lg text-sm font-medium text-slate-600 aria-selected:bg-white aria-selected:text-slate-900 aria-selected:shadow-sm"
            >
              {m === 'log' ? 'Bills' : 'Recheck'}
            </button>
          ))}
        </div>
      )}

      {mode === 'recheck' && tab.bills.length > 0 ? (
        <RecheckView
          tab={tab}
          open={editable}
          editingId={editingId}
          editor={editor}
          onEdit={setEditingId}
          addMissed={addMissed}
        />
      ) : (
        <>
          {open && newBill()}
          {!open && editable && addMissed}
          <BillList tab={tab} open={editable} editingId={editingId} editor={editor} onEdit={setEditingId} />
          {open && tab.bills.length > 0 && <SettleCard groupId={groupId} tab={tab} uid={user.uid} />}
          {open && tab.createdBy === user.uid && <DeleteTab groupId={groupId} tabId={tab.id} />}
        </>
      )}
    </AppShell>
  );
}

/**
 * The sum anyone checking a settled tab can follow: the bills as printed,
 * plus what was spread on top (or taken off), equals what was paid.
 */
function SettledSummary({ groupId, tab, canReopen }: { groupId: string; tab: TabWithId; canReopen: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = tabBreakdown(tab.bills, tab.paidPaise ?? 0);
  const pct = b.printedPaise > 0 ? ` (${((Math.abs(b.differencePaise) / b.printedPaise) * 100).toFixed(1)}%)` : '';
  const differenceLabel =
    b.unpricedCount > 0
      ? `${b.unpricedCount} unpriced ${b.unpricedCount === 1 ? 'item' : 'items'}, tax and charges`
      : b.differencePaise >= 0
        ? `Tax and charges${pct}`
        : `Discount${pct}`;

  const reopen = async () => {
    if (
      !window.confirm(
        `Undo settling this tab? The expenses it added move to Deleted (with who did it, and they can be seen there), and the tab opens again so you can fix it and settle once more.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The tab's listener shows it open again as soon as the server commits.
      await reopenTab({ groupId, tabId: tab.id });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <dl className="tabular space-y-1 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-100">
        <div className="flex justify-between gap-3">
          <dt>Bills, as printed</dt>
          <dd>{formatPaise(b.printedPaise)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{differenceLabel}</dt>
          <dd>{b.differencePaise >= 0 ? '+' : '−'}{formatPaise(Math.abs(b.differencePaise))}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-emerald-200 pt-1 font-semibold">
          <dt>Paid</dt>
          <dd>{formatPaise(b.paidPaise)}</dd>
        </div>
      </dl>
      <p className="text-xs text-pretty text-slate-500">
        Each item got its share of the {b.differencePaise >= 0 ? 'extra' : 'discount'} in proportion to its price;
        the “With tax” column below shows what each one came to. Each day’s food, drinks and so on are separate
        expenses in the group.
      </p>
      {canReopen && (
        <>
          <ErrorNote>{error}</ErrorNote>
          <Button variant="secondary" busy={busy} onClick={reopen} className="w-full">
            Undo settle and reopen
          </Button>
        </>
      )}
    </div>
  );
}

/** When it ran, what is logged so far, and where it is going by category. */
function Summary({ groupId, tab, open, canReopen }: { groupId: string; tab: TabWithId; open: boolean; canReopen: boolean }) {
  const dateFormat = useDisplayDateFormat();
  const [error, setError] = useState<string | null>(null);
  const items = tabItems(tab.bills).map((e) => e.item);
  const unpriced = items.filter((i) => i.pricePaise === null).length;
  const byCategory = categoryTotals(items);
  const firstBill = tab.bills[0]?.date;

  const changeStart = async (value: string) => {
    if (firstBill && value > firstBill) {
      return setError(`The first bill is on ${formatDate(firstBill, dateFormat)}, so the tab can't start after it.`);
    }
    setError(null);
    try {
      await saveTabStartDate(groupId, tab.id, value);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Card className="space-y-3">
      {open ? (
        <Field label="Started on">
          <DateField value={tab.startDate} onChange={(v) => void changeStart(v)} required />
        </Field>
      ) : (
        <p className="text-sm text-slate-600">
          {tabDates(tab, dateFormat)}
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>

      {tab.status === 'settled' ? (
        <SettledSummary groupId={groupId} tab={tab} canReopen={canReopen} />
      ) : (
        <div>
          <p className="text-sm text-slate-500">Logged so far, before tax</p>
          <p className="font-display tabular text-2xl font-semibold">{formatPaise(pricedTotal(items))}</p>
          <p className="text-xs text-pretty text-slate-500">
            {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}, {items.length}{' '}
            {items.length === 1 ? 'item' : 'items'}
            {unpriced > 0 && ` — ${unpriced} without a price, which share what’s left when you settle`}
          </p>
        </div>
      )}

      {byCategory.length > 1 && (
        <ul className="flex flex-wrap gap-1.5">
          {byCategory.map(([category, paise]) => (
            <li key={category} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
              {categoryInfo(category).label} <span className="tabular font-medium">{formatPaise(paise)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function categoryTotals(items: readonly TabItem[]): [string, number][] {
  const totals = new Map<string, number>();
  for (const item of items) totals.set(item.category, (totals.get(item.category) ?? 0) + (item.pricePaise ?? 0));
  return [...totals].filter(([, paise]) => paise > 0).sort((a, b) => b[1] - a[1]);
}

interface DraftItem {
  key: number;
  name: string;
  category: string;
  /** Empty means one. */
  qtyRaw: string;
  /** Price of one. */
  priceRaw: string;
}

let draftKey = 0;
const draftItem = (item?: TabItem): DraftItem => ({
  key: ++draftKey,
  name: item?.name ?? '',
  category: item?.category ?? DEFAULT_TAB_CATEGORY,
  qtyRaw: item && itemQty(item) > 1 ? String(itemQty(item)) : '',
  priceRaw: item?.pricePaise ? paiseToDecimalString(Math.round(item.pricePaise / itemQty(item))) : '',
});

const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
/** null when what was typed is not a whole number from 1 up. */
const parseQty = (raw: string): number | null => {
  if (!raw.trim()) return 1;
  const qty = Number(raw);
  return Number.isInteger(qty) && qty >= 1 && qty <= MAX_TAB_ITEM_QTY ? qty : null;
};

/**
 * Adds a bill, or edits `bill` when given. `onDone` runs after saving and
 * offers Cancel; without it (the always-open add form) the form just resets
 * for the next slip.
 */
function BillForm({
  tab, bill, suggestions, save, onDone,
}: {
  tab: TabWithId;
  bill: TabBill | null;
  suggestions: TabSuggestion[];
  /** Stores the tab's whole bill list: directly while open, re-spread on the server once settled. */
  save: (bills: TabBill[]) => Promise<void>;
  onDone?: () => void;
}) {
  const settled = tab.status === 'settled';
  // A missed slip on a settled tab belongs inside the stay, which ended at checkout.
  const defaultDate = settled ? (tab.endDate ?? tab.bills.at(-1)?.date ?? tab.startDate) : maxDate(localDateString(), tab.startDate);
  const [date, setDate] = useState(bill?.date ?? defaultDate);
  const [time, setTime] = useState(bill?.time ?? '');
  const [label, setLabel] = useState(bill?.label ?? '');
  const [items, setItems] = useState<DraftItem[]>(() => (bill ? bill.items.map(draftItem) : [draftItem()]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setItem = (key: number, patch: Partial<DraftItem>) =>
    setItems((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  // A new row takes the previous row's category: a bar round is usually all drinks.
  const addItem = () => setItems((rows) => [...rows, { ...draftItem(), category: rows.at(-1)?.category ?? DEFAULT_TAB_CATEGORY }]);
  const removeItem = (key: number) => setItems((rows) => (rows.length > 1 ? rows.filter((r) => r.key !== key) : rows));

  const byName = useMemo(() => new Map(suggestions.map((s) => [nameKey(s.name), s])), [suggestions]);
  const lines = items.map((row) => {
    const each = row.priceRaw.trim() ? parseRupeesToPaise(row.priceRaw) : null;
    // "2× Beer" typed with the quantity box left empty means two.
    const fromName = row.qtyRaw.trim() ? null : splitQtyFromName(row.name);
    const qty = fromName && fromName.qty <= MAX_TAB_ITEM_QTY ? fromName.qty : parseQty(row.qtyRaw);
    const name = fromName && fromName.qty > 1 ? fromName.name : row.name;
    return { name, each, qty, amount: each !== null && each > 0 && qty !== null ? each * qty : null };
  });
  const bump = (row: DraftItem, by: number) => {
    const qty = Math.min(MAX_TAB_ITEM_QTY, Math.max(1, (parseQty(row.qtyRaw) ?? 1) + by));
    setItem(row.key, { qtyRaw: qty === 1 ? '' : String(qty) });
  };
  const billTotal = lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);

  /** Typing a name ordered before brings its category and price along, unless a price is already in. */
  const typeName = (row: DraftItem, name: string) => {
    const known = byName.get(nameKey(name));
    setItem(row.key, {
      name,
      ...(known && !row.priceRaw.trim()
        ? { category: known.category, priceRaw: known.unitPaise ? paiseToDecimalString(known.unitPaise) : '' }
        : {}),
    });
  };

  /** One tap per order: a second tap on the same thing makes it two. */
  const addSuggestion = (s: TabSuggestion) =>
    setItems((rows) => {
      const same = rows.find((row) => nameKey(row.name) === nameKey(s.name));
      if (same) {
        return rows.map((row) => (row === same ? { ...row, qtyRaw: String((parseQty(row.qtyRaw) ?? 1) + 1) } : row));
      }
      const filled = {
        ...draftItem(),
        name: s.name,
        category: s.category,
        priceRaw: s.unitPaise ? paiseToDecimalString(s.unitPaise) : '',
      };
      const last = rows.at(-1);
      return last && !last.name.trim() && !last.priceRaw.trim() ? [...rows.slice(0, -1), filled] : [...rows, filled];
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const badPrice = items.find((row, i) => row.priceRaw.trim() && lines[i]!.each === null);
    if (badPrice) return setError(`The price of ${badPrice.name || 'an item'} is not a valid amount.`);
    const badQty = items.find((_, i) => lines[i]!.qty === null);
    if (badQty) return setError(`The quantity of ${badQty.name || 'an item'} must be a whole number from 1 to ${MAX_TAB_ITEM_QTY}.`);
    if (!bill && tab.bills.length >= MAX_TAB_BILLS) return setError(`A tab holds at most ${MAX_TAB_BILLS} bills.`);
    let cleaned: TabBill;
    try {
      cleaned = cleanTabBill(
        {
          id: bill?.id ?? crypto.randomUUID(),
          date,
          time: time || null,
          label,
          items: items.map((row, i) => ({
            name: lines[i]!.name,
            category: row.category,
            pricePaise: lines[i]!.each === null ? null : lines[i]!.each! * lines[i]!.qty!,
            qty: lines[i]!.qty!,
          })),
        },
        tab,
      );
    } catch (err) {
      return setError((err as Error).message);
    }
    setBusy(true);
    setError(null);
    try {
      await save(upsertTabBill(tab.bills, cleaned));
      if (onDone) {
        onDone();
      } else {
        // Ready for the next slip from the same counter: same day, fresh rows.
        setTime('');
        setLabel('');
        setItems([draftItem()]);
        setBusy(false);
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!bill || !window.confirm('Remove this bill from the tab?')) return;
    setBusy(true);
    try {
      await save(tab.bills.filter((b) => b.id !== bill.id));
      onDone?.();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <p className="font-display text-lg font-semibold">{bill ? 'Edit bill' : 'Add a bill'}</p>
        {settled && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-pretty text-slate-600 ring-1 ring-slate-200">
            This tab is settled. Saving spreads the same {formatPaise(tab.paidPaise ?? 0)} you paid over the bills
            again, and the tab’s expenses update to match. A change that leaves every amount alone, like a
            quantity, only updates the item list in that expense’s note.
          </p>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
          <Field label="Date">
            <DateField value={date} onChange={setDate} required />
          </Field>
          <Field label="Time">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label="Label (optional)">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={MAX_TAB_BILL_LABEL_LENGTH}
            placeholder="Lunch, Dinner, Bar…"
          />
        </Field>

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Items</legend>
          {suggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500">Ordered before — tap to add</p>
              <ul className="flex flex-wrap gap-1.5">
                {suggestions.slice(0, 8).map((s) => (
                  <li key={nameKey(s.name)}>
                    <button
                      type="button"
                      onClick={() => addSuggestion(s)}
                      className="min-h-11 rounded-full bg-white px-3 text-sm ring-1 ring-slate-300 hover:ring-brand-600"
                    >
                      {s.name}
                      {s.unitPaise !== null && <span className="tabular text-slate-500"> {formatPaise(s.unitPaise)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <datalist id={`tab-items-${tab.id}`}>
            {suggestions.map((s) => (
              <option key={nameKey(s.name)} value={s.name} />
            ))}
          </datalist>
          {items.map((row, i) => (
            <div key={row.key} className="space-y-2 rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
              <div className="flex gap-2">
                <Input
                  aria-label={`Item ${i + 1}`}
                  value={row.name}
                  onChange={(e) => typeName(row, e.target.value)}
                  list={`tab-items-${tab.id}`}
                  autoComplete="off"
                  maxLength={MAX_TAB_ITEM_NAME_LENGTH}
                  placeholder={i === 0 ? 'Cafe Americano' : 'Item'}
                  className="min-w-0 flex-1"
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(row.key)}
                    aria-label={`Remove ${row.name || `item ${i + 1}`}`}
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-slate-200 hover:text-red-600"
                  >
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <select
                  aria-label={`Category of item ${i + 1}`}
                  value={row.category}
                  onChange={(e) => setItem(row.key, { category: e.target.value })}
                  className={SELECT}
                >
                  {categoryOptions(row.category).map((c) => (
                    <option key={c} value={c}>{categoryInfo(c).label}</option>
                  ))}
                </select>
                <Input
                  aria-label={`Price of one of item ${i + 1}, in rupees`}
                  inputMode="decimal"
                  value={row.priceRaw}
                  onChange={(e) => setItem(row.key, { priceRaw: e.target.value })}
                  placeholder="₹ each"
                  className="tabular text-right"
                />
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => bump(row, -1)}
                  disabled={(lines[i]!.qty ?? 1) <= 1}
                  aria-label={`One fewer ${row.name || `of item ${i + 1}`}`}
                  className="grid size-11 place-items-center rounded-xl bg-white text-lg ring-1 ring-slate-300 disabled:opacity-40"
                >
                  −
                </button>
                <div className="w-14 shrink-0">
                  <Input
                    aria-label={`Quantity of item ${i + 1}`}
                    inputMode="numeric"
                    value={row.qtyRaw}
                    onChange={(e) => setItem(row.key, { qtyRaw: e.target.value })}
                    placeholder="1"
                    className="tabular text-center"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => bump(row, 1)}
                  aria-label={`One more ${row.name || `of item ${i + 1}`}`}
                  className="grid size-11 place-items-center rounded-xl bg-white text-lg ring-1 ring-slate-300"
                >
                  +
                </button>
                <span className="tabular min-w-0 flex-1 text-right text-sm">
                  {lines[i]!.amount !== null ? (
                    <>
                      {(lines[i]!.qty ?? 1) > 1 && (
                        <span className="text-slate-500">{lines[i]!.qty} × {formatPaise(lines[i]!.each!)} = </span>
                      )}
                      <span className="font-medium">{formatPaise(lines[i]!.amount!)}</span>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400">no price</span>
                  )}
                </span>
              </div>
            </div>
          ))}
          {items.length < MAX_TAB_BILL_ITEMS && (
            <Button type="button" variant="secondary" onClick={addItem} className="w-full">
              Add item
            </Button>
          )}
          <p className="text-xs text-pretty text-slate-500">
            Enter the price of one as printed, before tax. Tax, service charge and anything else not in the item
            prices is added to the items in proportion when you settle. Leave a price empty if you don’t know it.
          </p>
        </fieldset>

        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-500">This bill</span>
          <span className="tabular font-medium">{formatPaise(billTotal)}</span>
        </div>
        <Button type="submit" busy={busy} disabled={!items.some((row) => row.name.trim())} className="w-full">
          {bill ? 'Save bill' : 'Add bill'}
        </Button>
        {(bill || onDone) && (
          <div className="flex justify-between gap-3">
            {onDone && (
              <button type="button" onClick={onDone} className="min-h-11 text-sm text-slate-600 hover:underline">
                Cancel
              </button>
            )}
            {bill && (
              <button type="button" onClick={remove} className="min-h-11 text-sm text-red-600 hover:underline">
                Remove bill
              </button>
            )}
          </div>
        )}
      </form>
    </Card>
  );
}

/** The presets, plus a custom category already on the item so editing never drops it. */
function categoryOptions(current: string): string[] {
  const presets = PRESET_CATEGORIES.map((p) => p.id);
  return presets.includes(current) ? presets : [...presets, current];
}

const maxDate = (a: string, b: string) => (a > b ? a : b);

/** Newest first: on a phone the bill you just added sits under the form. */
function BillList({
  tab, open, editingId, editor, onEdit,
}: {
  tab: TabWithId;
  open: boolean;
  editingId: string | null;
  /** The form for the bill being edited, shown in that bill's place. */
  editor: ReactNode;
  onEdit: (billId: string) => void;
}) {
  const dateFormat = useDisplayDateFormat();
  // Settled tabs store only the total; each item's share is recomputed exactly as it was written,
  // so the printed price and what it actually cost sit side by side.
  const shares = useMemo(() => {
    if (tab.status !== 'settled' || !tab.paidPaise) return null;
    const { shares: amounts } = tabBreakdown(tab.bills, tab.paidPaise);
    return amounts && new Map(tabItems(tab.bills).map((e, i) => [e.item, amounts[i]!]));
  }, [tab]);

  if (tab.bills.length === 0) return null;
  return (
    <ul className="space-y-2">
      {shares && (
        <li className="flex justify-end gap-3 px-3 text-xs text-slate-500">
          <span>Printed</span>
          <span className="w-24 text-right">With tax</span>
        </li>
      )}
      {[...tab.bills].reverse().map((bill) => bill.id === editingId ? <li key={bill.id}>{editor}</li> : (
        <li key={bill.id} className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
          <div className="flex items-baseline gap-3">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-medium">{formatDate(bill.date, dateFormat)}</span>
              {bill.time && <span className="text-slate-500"> · {formatTime(bill.time)}</span>}
              {bill.label && <span className="text-slate-500"> · {bill.label}</span>}
            </p>
            <span className="tabular text-sm font-medium">{formatPaise(pricedTotal(bill.items))}</span>
            {shares && (
              <span className="tabular w-24 text-right text-sm font-semibold">
                {formatPaise(bill.items.reduce((sum, item) => sum + (shares.get(item) ?? 0), 0))}
              </span>
            )}
          </div>
          <ul className="mt-1.5 space-y-0.5">
            {bill.items.map((item, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="min-w-0 flex-1 whitespace-pre-line text-slate-700">
                  {itemQty(item) > 1 && <span className="tabular">{itemQty(item)}× </span>}
                  {item.name} <span className="text-xs text-slate-400">{categoryInfo(item.category).label}</span>
                </span>
                {item.pricePaise !== null ? (
                  <span className="tabular shrink-0 text-slate-600">{formatPaise(item.pricePaise)}</span>
                ) : (
                  <span className="shrink-0 text-xs text-slate-400">no price</span>
                )}
                {shares?.has(item) && (
                  <span className="tabular w-24 shrink-0 text-right text-slate-800">{formatPaise(shares.get(item)!)}</span>
                )}
              </li>
            ))}
          </ul>
          {open && (
            <button
              type="button"
              onClick={() => onEdit(bill.id)}
              className="mt-1 min-h-11 text-sm font-medium text-brand-700 hover:underline"
            >
              Edit
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function SettleCard({ groupId, tab, uid }: { groupId: string; tab: TabWithId; uid: string }) {
  const navigate = useNavigate();
  const { members } = useMembers(groupId);
  const me = members.find((m) => m.uid === uid)?.id ?? '';
  const lastBill = tab.bills.at(-1)!.date;
  // Settled before and undone: start from the same amount, payer and split.
  const [paidRaw, setPaidRaw] = useState(tab.settle ? paiseToDecimalString(tab.settle.paidPaise) : '');
  const [endDate, setEndDate] = useState(maxDate(localDateString(), lastBill));
  const [paidBy, setPaidBy] = useState<string | null>(tab.settle?.paidBy ?? null);
  const [splitWith, setSplitWith] = useState<string[] | null>(tab.settle?.splitWith ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateFormat = useDisplayDateFormat();

  // Default: you paid it and it was all yours.
  const payer = paidBy ?? me;
  const sharers = splitWith ?? (me ? [me] : []);
  const paidPaise = parseRupeesToPaise(paidRaw);
  const endError = endDate < lastBill ? `The last bill is on ${formatDate(lastBill, dateFormat)}; checkout can’t be before it.` : null;
  const preview = useMemo(() => {
    if (!paidPaise) return null;
    try {
      return { expenses: tabExpenses(paidPaise, tab.bills), error: null };
    } catch (err) {
      return { expenses: null, error: (err as Error).message };
    }
  }, [paidPaise, tab.bills]);
  const count = preview?.expenses?.length ?? 0;

  const toggle = (memberId: string) =>
    setSplitWith(sharers.includes(memberId) ? sharers.filter((id) => id !== memberId) : [...sharers, memberId]);

  const settle = async () => {
    if (!paidPaise || !preview?.expenses || endError) return;
    if (!window.confirm(`Record ${count} expenses totalling ${formatPaise(paidPaise)}? The tab then closes.`)) return;
    setBusy(true);
    setError(null);
    try {
      await settleTab({ groupId, tab, paidPaise, endDate, paidBy: payer, splitWith: sharers, uid });
      navigate(`/group/${groupId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3">
      <div>
        <p className="font-display text-lg font-semibold">Settle the tab</p>
        <p className="text-sm text-pretty text-slate-500">
          Paying for extra nights at the same counter? Leave them out of this total and add them as a separate Stay
          expense.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Total paid (₹)">
          <Input inputMode="decimal" value={paidRaw} onChange={(e) => setPaidRaw(e.target.value)} placeholder="0.00" className="tabular" />
        </Field>
        <Field label="Checked out">
          <DateField value={endDate} onChange={setEndDate} required />
        </Field>
      </div>
      <ErrorNote>{endError}</ErrorNote>
      <Field label="Paid by">
        <select value={payer} onChange={(e) => setPaidBy(e.target.value)} className={SELECT}>
          <option value="" disabled>Choose</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (you)` : m.name}</option>
          ))}
        </select>
      </Field>
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-slate-700">Split each expense equally between</p>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={sharers.includes(m.id)}
              onClick={() => toggle(m.id)}
              className="min-h-11 rounded-full px-3 text-sm ring-1 ring-slate-300 aria-pressed:bg-brand-600 aria-pressed:text-on-solid aria-pressed:ring-brand-600"
            >
              {m.id === me ? 'You' : m.name}
            </button>
          ))}
        </div>
      </div>

      {preview?.error && <ErrorNote>{preview.error}</ErrorNote>}
      {preview?.expenses && paidPaise && <ChargesNote paidPaise={paidPaise} tab={tab} />}
      {preview?.expenses && (
        <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          {preview.expenses.map((e) => (
            <li key={`${e.date}-${e.category}`} className="flex justify-between gap-3">
              <span>
                {formatDate(e.date, dateFormat)} <span className="text-slate-500">· {categoryInfo(e.category).label}</span>
              </span>
              <span className="tabular">{formatPaise(e.amountPaise)}</span>
            </li>
          ))}
        </ul>
      )}

      <ErrorNote>{error}</ErrorNote>
      <Button
        onClick={settle}
        busy={busy}
        disabled={!preview?.expenses || !!endError || !payer || sharers.length === 0}
        className="w-full"
      >
        {count > 0 ? `Settle and add ${count} ${count === 1 ? 'expense' : 'expenses'}` : 'Settle'}
      </Button>
    </Card>
  );
}

/** Says where the money that is not in the item prices goes. */
function ChargesNote({ paidPaise, tab }: { paidPaise: number; tab: TabWithId }) {
  const items = tabItems(tab.bills).map((e) => e.item);
  const priced = pricedTotal(items);
  const unpriced = items.filter((i) => i.pricePaise === null).length;
  const diff = paidPaise - priced;
  const pct = priced > 0 ? ` (${((Math.abs(diff) / priced) * 100).toFixed(1)}%)` : '';

  let text: string;
  if (unpriced > 0) {
    text = `${formatPaise(diff)} left after the priced items is shared by the ${unpriced} ${unpriced === 1 ? 'item' : 'items'} without a price, tax included. Price every item for an exact split.`;
  } else if (diff > 0) {
    text = `Tax and charges: ${formatPaise(diff)}${pct} on top of the item prices, added to each item in proportion.`;
  } else if (diff < 0) {
    text = `Discount: ${formatPaise(-diff)}${pct} off the item prices, taken off each item in proportion.`;
  } else {
    return null;
  }
  return <p className="text-sm text-pretty text-slate-600">{text}</p>;
}

function DeleteTab({ groupId, tabId }: { groupId: string; tabId: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={async () => {
        if (!window.confirm('Delete this tab and every bill logged in it?')) return;
        await deleteTab(groupId, tabId);
        navigate(`/group/${groupId}/tabs`, { replace: true });
      }}
      className="min-h-11 text-sm text-red-600 hover:underline"
    >
      Delete tab
    </button>
  );
}
