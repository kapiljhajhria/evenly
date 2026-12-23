import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { Expense, Money, WithId } from '@app/shared';
import {
  categoryInfo, cleanTabBill, mayManageSettledTab, settleOf, DEFAULT_TAB_CATEGORY, formatDate, formatTime, itemQty, localDateString,
  MAX_TAB_BILL_ITEMS, MAX_TAB_BILL_LABEL_LENGTH, MAX_TAB_BILLS, MAX_TAB_ITEM_NAME_LENGTH, MAX_TAB_ITEM_QTY,
  PRESET_CATEGORIES, pricedTotal, splitQtyFromName, tabBreakdown, tabItemKey, tabExpenses, tabItems,
  tabSuggestions, upsertTabBill, type TabBill, type TabItem, type TabSuggestion,
} from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useAllExpenses } from '../../hooks/useExpenses.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { celebrate } from '../moments/moments.js';
import { AppShell, DOCK_BUTTON } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Avatar, Button, Card, CONTROL, ErrorNote, Field, FullPageSpinner, Heading, Input, Panel, Segmented } from '../../components/ui.js';
import {
  deleteTab, reopenTab, saveTabBills, saveTabStartDate, settleTab, updateSettledTab, useTabs, type TabWithId,
} from './api.js';
import { AmountBar, Figure } from '../group/GroupHero.js';
import { tabDates } from './tabDates.js';
import { OrderedView } from './OrderedView.js';
import { RecheckView } from './Recheck.js';
import { categoryColor, categoryTotals } from './tabCategories.js';
import { useMoney } from '../../lib/money.js';

const SELECT = `min-h-12 ${CONTROL}`;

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
  const [mode, setMode] = useState<'log' | 'ordered' | 'recheck'>('log');
  const [addingMissed, setAddingMissed] = useState(false);
  // The dock's shortcut to the settle form steps aside once that form is on screen.
  const [settleSeen, setSettleSeen] = useState(false);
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
  const switchTo = (next: 'log' | 'ordered' | 'recheck') => {
    setMode(next);
    setEditingId(null);
    setAddingMissed(false);
  };

  return (
    <AppShell
      title={tab.name}
      back={`/group/${groupId}/tabs`}
      members={members}
      me={members.find((m) => m.uid === user.uid)?.id ?? null}
      hero={tab.status === 'open' ? <LoggedSoFar tab={tab} /> : <SettledHero tab={tab} />}
      dock={
        open && mode === 'log' && tab.bills.length > 0 && !settleSeen ? (
          <Button
            className={DOCK_BUTTON}
            onClick={() => document.getElementById(SETTLE_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            Settle the tab
          </Button>
        ) : undefined
      }
    >
      <Summary groupId={groupId} tab={tab} open={open} canReopen={mayManageSettled} />
      {tab.status === 'settled' && group.status === 'active' && !expensesLoading && !mayManageSettled && (
        <p className="text-sm text-pretty text-slate-500">
          {settle
            ? `Only ${members.find((m) => m.id === settle.paidBy)?.name ?? 'the person who paid'} or the group creator can change this tab now that it is settled.`
            : 'This tab’s expenses could not be found, so it can no longer be changed here.'}
        </p>
      )}

      {tab.bills.length > 0 && (
        <Segmented
          label="View"
          value={mode}
          options={[['log', 'Bills'], ['ordered', 'Most ordered'], ['recheck', 'Recheck']]}
          onChange={switchTo}
        />
      )}

            {mode === 'ordered' && tab.bills.length > 0 ? (
        <OrderedView tab={tab} />
      ) : mode === 'recheck' && tab.bills.length > 0 ? (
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
          {open && tab.bills.length > 0 && <SettleCard groupId={groupId} tab={tab} uid={user.uid} onSeen={setSettleSeen} />}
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
  const money = useMoney();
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
    <div className="space-y-3">
      <dl className="tabular divide-y divide-slate-200 border-y border-slate-200 text-base">
        <div className="flex justify-between gap-3 py-2.5">
          <dt>Bills, as printed</dt>
          <dd className="font-semibold">{money(b.printedPaise)}</dd>
        </div>
        <div className="flex justify-between gap-3 py-2.5">
          <dt>{differenceLabel}</dt>
          <dd className="font-semibold">
            {b.differencePaise >= 0 ? '+' : '−'}
            {money(Math.abs(b.differencePaise))}
          </dd>
        </div>
        <div className="flex justify-between gap-3 py-2.5 font-bold">
          <dt>Paid</dt>
          <dd>{money(b.paidPaise)}</dd>
        </div>
      </dl>
      <p className="text-sm text-pretty text-slate-500">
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

const SETTLE_ID = 'settle-tab';

/** What is logged so far, and where it is going by category. */
function LoggedSoFar({ tab }: { tab: TabWithId }) {
  const money = useMoney();
  const items = tabItems(tab.bills).map((e) => e.item);
  const unpriced = items.filter((i) => i.pricePaise === null).length;
  return (
    <div className="space-y-3.5">
      <Figure
        figure={money(pricedTotal(items))}
        note={
          <>
            logged so far, before tax. {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}, {items.length}{' '}
            {items.length === 1 ? 'item' : 'items'}
            {unpriced > 0 && ` — ${unpriced} without a price, which share what’s left when you settle`}
          </>
        }
      />
      <CategoryStrip items={items} />
    </div>
  );
}

/** A settled tab: the bills as printed, and beside them the tax that came on top. */
function SettledHero({ tab }: { tab: TabWithId }) {
  const b = tabBreakdown(tab.bills, tab.paidPaise ?? 0);
  return (
    <div className="space-y-3.5">
      <PrintedAndTax printed={b.printedPaise} paid={b.paidPaise} />
      <CategoryStrip items={tabItems(tab.bills).map((e) => e.item)} />
    </div>
  );
}

/** The bills as one bar and the charges on top as a second one, to the same scale. */
function PrintedAndTax({ printed, paid }: { printed: number; paid: number }) {
  const money = useMoney();
  const extra = paid - printed;
  const percent = extra > 0 && paid > 0 ? Math.min(60, Math.max(3, (extra / paid) * 100)) : 0;
  return (
    <div>
      <div className="flex gap-1">
        <div className="min-w-0 flex-1">
          <AmountBar label="Bills as printed" amount={money(printed)} />
        </div>
        {percent > 0 && <div aria-hidden className="rounded-xl bg-(--person-1)" style={{ width: `${percent}%` }} />}
      </div>
      <p className="tabular mt-2 flex justify-between gap-3 text-base font-bold">
        <span>Paid {money(paid)}</span>
        {extra !== 0 && <span>{extra > 0 ? `${money(extra)} on top` : `${money(-extra)} off`}</span>}
      </p>
    </div>
  );
}

function CategoryStrip({ items }: { items: readonly TabItem[] }) {
  const money = useMoney();
  const byCategory = categoryTotals(items);
  if (byCategory.length < 2) return null;
  
  return (
    <div className="space-y-2">
      <div aria-hidden className="flex h-3.5 gap-0.5 overflow-hidden rounded-[5px] bg-edge shadow-[0_0_0_2px_var(--color-edge)]">
        {byCategory.map(([category, paise], index) => (
          <span key={category} className="min-w-1" style={{ flex: `${paise} 0 0`, background: categoryColor(index) }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {byCategory.map(([category, paise], index) => (
          <li key={category} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 rounded-[3px] shadow-[0_0_0_1.5px_var(--color-edge)]"
              style={{ background: categoryColor(index) }}
            />
            {categoryInfo(category).label} <span className="tabular font-bold">{money(paise)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** When the tab ran and, once settled, how the sum was made. */
function Summary({ groupId, tab, open, canReopen }: { groupId: string; tab: TabWithId; open: boolean; canReopen: boolean }) {
  const dateFormat = useDisplayDateFormat();
  const [error, setError] = useState<string | null>(null);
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
        <label className="flex items-center justify-between gap-4">
          <span className="text-base font-semibold">Started on</span>
          <span className="w-44">
            <DateField value={tab.startDate} onChange={(v) => void changeStart(v)} required />
          </span>
        </label>
      ) : (
        <p className="text-base text-slate-600">{tabDates(tab, dateFormat)}</p>
      )}
      <ErrorNote>{error}</ErrorNote>

      {tab.status === 'settled' && <SettledSummary groupId={groupId} tab={tab} canReopen={canReopen} />}
    </Card>
  );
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
const draftItem = (money: Money, item?: TabItem): DraftItem => ({
  key: ++draftKey,
  name: item?.name ?? '',
  category: item?.category ?? DEFAULT_TAB_CATEGORY,
  qtyRaw: item && itemQty(item) > 1 ? String(itemQty(item)) : '',
  priceRaw: item?.pricePaise ? money.input(Math.round(item.pricePaise / itemQty(item))) : '',
});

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
  const money = useMoney();
  const settled = tab.status === 'settled';
  // A missed slip on a settled tab belongs inside the stay, which ended at checkout.
  const defaultDate = settled ? (tab.endDate ?? tab.bills.at(-1)?.date ?? tab.startDate) : maxDate(localDateString(), tab.startDate);
  const [date, setDate] = useState(bill?.date ?? defaultDate);
  const [time, setTime] = useState(bill?.time ?? '');
  const [label, setLabel] = useState(bill?.label ?? '');
  const [items, setItems] = useState<DraftItem[]>(() => (bill ? bill.items.map((item) => draftItem(money, item)) : [draftItem(money)]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setItem = (key: number, patch: Partial<DraftItem>) =>
    setItems((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  // A new row takes the previous row's category: a bar round is usually all drinks.
  const addItem = () => setItems((rows) => [...rows, { ...draftItem(money), category: rows.at(-1)?.category ?? DEFAULT_TAB_CATEGORY }]);
  const removeItem = (key: number) => setItems((rows) => (rows.length > 1 ? rows.filter((r) => r.key !== key) : rows));

  const byName = useMemo(() => new Map(suggestions.map((s) => [tabItemKey(s.name), s])), [suggestions]);
  const lines = items.map((row) => {
    const each = row.priceRaw.trim() ? money.parse(row.priceRaw) : null;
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
    const known = byName.get(tabItemKey(name));
    setItem(row.key, {
      name,
      ...(known && !row.priceRaw.trim()
        ? { category: known.category, priceRaw: known.unitPaise ? money.input(known.unitPaise) : '' }
        : {}),
    });
  };

  /** One tap per order: a second tap on the same thing makes it two. */
  const addSuggestion = (s: TabSuggestion) =>
    setItems((rows) => {
      const same = rows.find((row) => tabItemKey(row.name) === tabItemKey(s.name));
      if (same) {
        return rows.map((row) => (row === same ? { ...row, qtyRaw: String((parseQty(row.qtyRaw) ?? 1) + 1) } : row));
      }
      const filled = {
        ...draftItem(money),
        name: s.name,
        category: s.category,
        priceRaw: s.unitPaise ? money.input(s.unitPaise) : '',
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
        setItems([draftItem(money)]);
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

  const form = (
    <form onSubmit={submit} className="space-y-4">
        <Heading>{bill ? 'Edit bill' : 'Add a bill'}</Heading>
        {settled && (
          <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-pretty text-amber-900">
            This tab is settled. Saving spreads the same {money.full(tab.paidPaise ?? 0)} you paid over the bills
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
          <legend className="mb-2 text-sm font-semibold">Items</legend>
          {suggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm text-slate-500">Ordered before. Tap to add.</p>
              <ul className="flex flex-wrap gap-1.5">
                {suggestions.slice(0, 8).map((s) => (
                  <li key={tabItemKey(s.name)}>
                    <button
                      type="button"
                      onClick={() => addSuggestion(s)}
                      className="min-h-11 rounded-btn bg-white px-3.5 text-base ring-1 ring-slate-200 transition ring-inset hover:ring-slate-400 active:scale-[0.97]"
                    >
                      {s.name}
                      {s.unitPaise !== null && <span className="tabular text-slate-500"> {money(s.unitPaise)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <datalist id={`tab-items-${tab.id}`}>
            {suggestions.map((s) => (
              <option key={tabItemKey(s.name)} value={s.name} />
            ))}
          </datalist>
          {items.map((row, i) => (
            <div key={row.key} className="space-y-2 rounded-xl bg-track/60 p-2.5">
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
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-200 hover:text-red-600"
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
                  aria-label={`Price of one of item ${i + 1}, in ${money.currency}`}
                  inputMode="decimal"
                  value={row.priceRaw}
                  onChange={(e) => setItem(row.key, { priceRaw: e.target.value })}
                  placeholder={`${money.symbol} each`}
                  className="tabular text-right"
                />
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => bump(row, -1)}
                  disabled={(lines[i]!.qty ?? 1) <= 1}
                  aria-label={`One fewer ${row.name || `of item ${i + 1}`}`}
                  className="grid size-11 place-items-center rounded-xl bg-white text-xl font-bold ring-1 ring-slate-300 ring-inset disabled:opacity-40"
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
                  className="grid size-11 place-items-center rounded-xl bg-white text-xl font-bold ring-1 ring-slate-300 ring-inset"
                >
                  +
                </button>
                <span className="tabular min-w-0 flex-1 text-right text-sm">
                  {lines[i]!.amount !== null ? (
                    <>
                      {(lines[i]!.qty ?? 1) > 1 && (
                        <span className="text-slate-500">{lines[i]!.qty} × {money(lines[i]!.each!)} = </span>
                      )}
                      <span className="text-base font-bold">{money(lines[i]!.amount!)}</span>
                    </>
                  ) : (
                    <span className="text-sm text-slate-500">no price</span>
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
          <p className="text-sm text-pretty text-slate-500">
            Enter the price of one as printed, before tax. Tax, service charge and anything else not in the item
            prices is added to the items in proportion when you settle. Leave a price empty if you don’t know it.
          </p>
        </fieldset>

        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center justify-between gap-3 text-base">
          <span className="text-slate-500">This bill</span>
          <span className="tabular text-xl font-bold">{money(billTotal)}</span>
        </div>
        <Button type="submit" busy={busy} disabled={!items.some((row) => row.name.trim())} className="w-full">
          {bill ? 'Save bill' : 'Add bill'}
        </Button>
        {(bill || onDone) && (
          <div className="flex justify-between gap-3">
            {onDone && (
              <button type="button" onClick={onDone} className="min-h-11 text-base font-semibold text-slate-600 underline underline-offset-4">
                Cancel
              </button>
            )}
            {bill && (
              <button type="button" onClick={remove} className="min-h-11 text-base font-semibold text-red-600 underline underline-offset-4">
                Remove bill
              </button>
            )}
          </div>
        )}
      </form>
  );
  // In a list it needs its own box; as the page's standing form it doesn't.
  return onDone ? <Panel>{form}</Panel> : <Card>{form}</Card>;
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
  const money = useMoney();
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
    <ul className="divide-y divide-slate-200 border-t border-slate-200">
      {shares && (
        <li className="flex justify-end gap-3 py-2 text-sm text-slate-500">
          <span>Printed</span>
          <span className="w-24 text-right">With tax</span>
        </li>
      )}
      {[...tab.bills].reverse().map((bill) => bill.id === editingId ? <li key={bill.id} className="py-3">{editor}</li> : (
        <li key={bill.id} className="pt-3.5 pb-1">
          <div className="flex items-baseline gap-3">
            <p className="min-w-0 flex-1 text-base">
              <span className="font-bold break-words">{bill.label || formatDate(bill.date, dateFormat)}</span>{' '}
              <span className="text-sm text-slate-500">
                {[bill.label && formatDate(bill.date, dateFormat), bill.time && formatTime(bill.time)].filter(Boolean).join(', ')}
              </span>
            </p>
            <span className={`tabular text-lg ${shares ? '' : 'font-bold'}`}>{money(pricedTotal(bill.items))}</span>
            {shares && (
              <span className="tabular w-24 text-right text-lg font-bold">
                {money(bill.items.reduce((sum, item) => sum + (shares.get(item) ?? 0), 0))}
              </span>
            )}
          </div>
          <ul className="mt-1 space-y-1">
            {bill.items.map((item, i) => (
              <li key={i} className="flex items-baseline gap-3 text-base">
                <span className="min-w-0 flex-1 whitespace-pre-line">
                  {itemQty(item) > 1 && <span className="tabular">{itemQty(item)}× </span>}
                  {item.name} <span className="text-sm text-slate-500">{categoryInfo(item.category).label}</span>
                </span>
                {item.pricePaise !== null ? (
                  <span className="tabular shrink-0 text-slate-600">{money(item.pricePaise)}</span>
                ) : (
                  <span className="shrink-0 text-sm text-slate-500">no price</span>
                )}
                {shares?.has(item) && (
                  <span className="tabular w-24 shrink-0 text-right font-semibold">{money(shares.get(item)!)}</span>
                )}
              </li>
            ))}
          </ul>
          {open && (
            <button
              type="button"
              onClick={() => onEdit(bill.id)}
              className="min-h-11 min-w-11 text-left text-base font-semibold text-brand-700 underline underline-offset-4"
            >
              Edit
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function SettleCard({
  groupId, tab, uid, onSeen,
}: {
  groupId: string;
  tab: TabWithId;
  uid: string;
  /** Tells the page whether this form is on screen. */
  onSeen: (seen: boolean) => void;
}) {
  const money = useMoney();
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => onSeen(entry!.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
    observer.observe(section.current!);
    return () => {
      observer.disconnect();
      onSeen(false);
    };
  }, [onSeen]);
  const navigate = useNavigate();
  const { members } = useMembers(groupId);
  const me = members.find((m) => m.uid === uid)?.id ?? '';
  const lastBill = tab.bills.at(-1)!.date;
  // Settled before and undone: start from the same amount, payer and split.
  const [paidRaw, setPaidRaw] = useState(tab.settle ? money.input(tab.settle.paidPaise) : '');
  const [endDate, setEndDate] = useState(maxDate(localDateString(), lastBill));
  const [paidBy, setPaidBy] = useState<string | null>(tab.settle?.paidBy ?? null);
  const [splitWith, setSplitWith] = useState<string[] | null>(tab.settle?.splitWith ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateFormat = useDisplayDateFormat();

  // Default: you paid it and it was all yours.
  const payer = paidBy ?? me;
  const sharers = splitWith ?? (me ? [me] : []);
  const paidPaise = money.parse(paidRaw);
  const endError = endDate < lastBill ? `The last bill is on ${formatDate(lastBill, dateFormat)}; checkout can’t be before it.` : null;
  const preview = useMemo(() => {
    if (!paidPaise) return null;
    try {
      return { expenses: tabExpenses(paidPaise, tab.bills, money), error: null };
    } catch (err) {
      return { expenses: null, error: (err as Error).message };
    }
  }, [paidPaise, tab.bills, money]);
  const count = preview?.expenses?.length ?? 0;

  const toggle = (memberId: string) =>
    setSplitWith(sharers.includes(memberId) ? sharers.filter((id) => id !== memberId) : [...sharers, memberId]);

  const settle = async () => {
    if (!paidPaise || !preview?.expenses || endError) return;
    if (!window.confirm(`Record ${count} expenses totalling ${money.full(paidPaise)}? The tab then closes.`)) return;
    setBusy(true);
    setError(null);
    try {
            await settleTab({ groupId, tab, paidPaise, endDate, paidBy: payer, splitWith: sharers, uid, money });
      celebrate({
        scene: 'tab',
        title: `${tab.name} is settled`,
        amount: money(paidPaise),
        note: `${count} ${count === 1 ? 'expense' : 'expenses'} added to the group`,
      });
      navigate(`/group/${groupId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    // Clears the sticky top bar when the dock's button scrolls here.
    <section ref={section} id={SETTLE_ID} className="scroll-mt-20 space-y-4 border-t border-slate-200 pt-5">
      <div>
        <Heading>Settle the tab</Heading>
        <p className="text-sm text-pretty text-slate-500">
          Paying for extra nights at the same counter? Leave them out of this total and add them as a separate Stay
          expense.
        </p>
      </div>
      {paidPaise ? <PrintedAndTax printed={pricedTotal(tabItems(tab.bills).map((e) => e.item))} paid={paidPaise} /> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Total paid (${money.symbol})`}>
          <Input inputMode="decimal" value={paidRaw} onChange={(e) => setPaidRaw(e.target.value)} placeholder={money.input(0)} className="tabular" />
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
      <div className="space-y-3">
        <Heading aside={`${sharers.length} ${sharers.length === 1 ? 'person' : 'people'}`}>Split each expense equally between</Heading>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-y-3">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={sharers.includes(m.id)}
              onClick={() => toggle(m.id)}
              className="group flex min-w-0 flex-col items-center gap-1 text-sm text-slate-500 aria-pressed:font-semibold aria-pressed:text-slate-900"
            >
              <span className="relative transition group-not-aria-pressed:opacity-35">
                <Avatar id={m.id} name={m.name} photoURL={m.photoURL} className="size-11" />
                {sharers.includes(m.id) && (
                  <span aria-hidden className="pop-in absolute -right-1.5 -bottom-1 grid size-5 place-items-center rounded-full bg-emerald-600 text-on-tone ring-2 ring-paper">
                    <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3.5">
                      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </span>
              <span className="max-w-full truncate px-0.5">{m.id === me ? 'You' : m.name}</span>
            </button>
          ))}
        </div>
      </div>

      {preview?.error && <ErrorNote>{preview.error}</ErrorNote>}
      {preview?.expenses && paidPaise && <ChargesNote paidPaise={paidPaise} tab={tab} />}
      {preview?.expenses && (
        <div>
          <Heading className="pb-2.5">
            Becomes {count} {count === 1 ? 'expense' : 'expenses'}
          </Heading>
          <ul className="divide-y divide-slate-200 border-y border-slate-200 text-base">
          {preview.expenses.map((e) => (
            <li key={`${e.date}-${e.category}`} className="flex justify-between gap-3 py-2.5">
              <span>
                {formatDate(e.date, dateFormat)} <span className="text-slate-500">· {categoryInfo(e.category).label}</span>
              </span>
              <span className="tabular font-bold">{money(e.amountPaise)}</span>
            </li>
          ))}
          </ul>
        </div>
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
    </section>
  );
}

/** Says where the money that is not in the item prices goes. */
function ChargesNote({ paidPaise, tab }: { paidPaise: number; tab: TabWithId }) {
  const money = useMoney();
  const items = tabItems(tab.bills).map((e) => e.item);
  const priced = pricedTotal(items);
  const unpriced = items.filter((i) => i.pricePaise === null).length;
  const diff = paidPaise - priced;
  const pct = priced > 0 ? ` (${((Math.abs(diff) / priced) * 100).toFixed(1)}%)` : '';

  let text: string;
  if (unpriced > 0) {
    text = `${money.full(diff)} left after the priced items is shared by the ${unpriced} ${unpriced === 1 ? 'item' : 'items'} without a price, tax included. Price every item for an exact split.`;
  } else if (diff > 0) {
    text = `Tax and charges: ${money.full(diff)}${pct} on top of the item prices, added to each item in proportion.`;
  } else if (diff < 0) {
    text = `Discount: ${money.full(-diff)}${pct} off the item prices, taken off each item in proportion.`;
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
      className="min-h-11 text-base font-semibold text-red-600 underline underline-offset-4"
    >
      Delete tab
    </button>
  );
}
