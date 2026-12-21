import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  categoryInfo, cleanTabBill, DEFAULT_TAB_CATEGORY, formatDate, formatPaise, formatTime, localDateString,
  MAX_TAB_BILL_ITEMS, MAX_TAB_BILL_LABEL_LENGTH, MAX_TAB_BILLS, MAX_TAB_ITEM_NAME_LENGTH, paiseToDecimalString,
  parseRupeesToPaise, PRESET_CATEGORIES, pricedTotal, spreadTab, tabExpenses, tabItems, upsertTabBill,
  type TabBill, type TabItem,
} from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Button, Card, ErrorNote, Field, FullPageSpinner, Input } from '../../components/ui.js';
import { deleteTab, saveTabBills, saveTabStartDate, settleTab, useTabs, type TabWithId } from './api.js';
import { tabDates } from './tabDates.js';

const BOX = 'w-full rounded-xl border-0 bg-white p-3 text-base ring-1 ring-slate-300/80 outline-none placeholder:text-slate-400 transition hover:ring-slate-400 focus:ring-2 focus:ring-brand-600';
const SELECT = `min-h-11 ${BOX} py-0`;

export function TabPage() {
  const { id: groupId, tabId } = useParams<{ id: string; tabId: string }>();
  const { user } = useAuth();
  const { group, loading } = useGroup(groupId);
  const { tabs, loading: tabsLoading } = useTabs(groupId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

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
  const editing = tab.bills.find((b) => b.id === editingId) ?? null;
  const edit = (billId: string) => {
    setEditingId(billId);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <AppShell title={tab.name} back={`/group/${groupId}/tabs`}>
      <Summary groupId={groupId} tab={tab} open={open} />

      {open && (
        <div ref={formRef} className="scroll-mt-20">
          <BillForm
            // A fresh form per bill being edited, so its rows load from that bill.
            key={editing?.id ?? 'new'}
            groupId={groupId}
            tab={tab}
            bill={editing}
            onDone={() => setEditingId(null)}
          />
        </div>
      )}

      <BillList tab={tab} open={open} editingId={editingId} onEdit={edit} />

      {open && tab.bills.length > 0 && <SettleCard groupId={groupId} tab={tab} uid={user.uid} />}

      {open && tab.createdBy === user.uid && <DeleteTab groupId={groupId} tabId={tab.id} />}
    </AppShell>
  );
}

/** When it ran, what is logged so far, and where it is going by category. */
function Summary({ groupId, tab, open }: { groupId: string; tab: TabWithId; open: boolean }) {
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
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-pretty text-emerald-800 ring-1 ring-emerald-100">
          Settled for <span className="tabular">{formatPaise(tab.paidPaise ?? 0)}</span>. Each day’s food, drinks and
          so on are now separate expenses in the group.
        </p>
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
  priceRaw: string;
}

let draftKey = 0;
const draftItem = (item?: TabItem): DraftItem => ({
  key: ++draftKey,
  name: item?.name ?? '',
  category: item?.category ?? DEFAULT_TAB_CATEGORY,
  priceRaw: item?.pricePaise ? paiseToDecimalString(item.pricePaise) : '',
});

/** Adds a bill, or edits `bill` when given. */
function BillForm({
  groupId, tab, bill, onDone,
}: { groupId: string; tab: TabWithId; bill: TabBill | null; onDone: () => void }) {
  const [date, setDate] = useState(bill?.date ?? maxDate(localDateString(), tab.startDate));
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

  const prices = items.map((row) => (row.priceRaw.trim() ? parseRupeesToPaise(row.priceRaw) : null));
  const billTotal = prices.reduce<number>((sum, p) => sum + (p && p > 0 ? p : 0), 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const bad = items.find((row, i) => row.priceRaw.trim() && prices[i] === null);
    if (bad) return setError(`The price of ${bad.name || 'an item'} is not a valid amount.`);
    if (!bill && tab.bills.length >= MAX_TAB_BILLS) return setError(`A tab holds at most ${MAX_TAB_BILLS} bills.`);
    let cleaned: TabBill;
    try {
      cleaned = cleanTabBill(
        {
          id: bill?.id ?? crypto.randomUUID(),
          date,
          time: time || null,
          label,
          items: items.map((row, i) => ({ name: row.name, category: row.category, pricePaise: prices[i] ?? null })),
        },
        tab,
      );
    } catch (err) {
      return setError((err as Error).message);
    }
    setBusy(true);
    setError(null);
    try {
      await saveTabBills(groupId, tab.id, upsertTabBill(tab.bills, cleaned));
      if (bill) {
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
      await saveTabBills(groupId, tab.id, tab.bills.filter((b) => b.id !== bill.id));
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <p className="font-display text-lg font-semibold">{bill ? 'Edit bill' : 'Add a bill'}</p>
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
          {items.map((row, i) => (
            <div key={row.key} className="space-y-2 rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
              <div className="flex gap-2">
                <Input
                  aria-label={`Item ${i + 1}`}
                  value={row.name}
                  onChange={(e) => setItem(row.key, { name: e.target.value })}
                  maxLength={MAX_TAB_ITEM_NAME_LENGTH}
                  placeholder={i === 0 ? '2× Beer' : 'Item'}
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
              <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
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
                  aria-label={`Price of item ${i + 1} in rupees`}
                  inputMode="decimal"
                  value={row.priceRaw}
                  onChange={(e) => setItem(row.key, { priceRaw: e.target.value })}
                  placeholder="₹ —"
                  className="tabular text-right"
                />
              </div>
            </div>
          ))}
          {items.length < MAX_TAB_BILL_ITEMS && (
            <Button type="button" variant="secondary" onClick={addItem} className="w-full">
              Add item
            </Button>
          )}
          <p className="text-xs text-pretty text-slate-500">
            Enter each line’s amount as printed, before tax. Tax and service charge are added to the items in
            proportion when you settle. Leave a price empty if you don’t know it.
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
        {bill && (
          <div className="flex justify-between gap-3">
            <button type="button" onClick={onDone} className="min-h-11 text-sm text-slate-600 hover:underline">
              Cancel
            </button>
            <button type="button" onClick={remove} className="min-h-11 text-sm text-red-600 hover:underline">
              Remove bill
            </button>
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
  tab, open, editingId, onEdit,
}: { tab: TabWithId; open: boolean; editingId: string | null; onEdit: (billId: string) => void }) {
  const dateFormat = useDisplayDateFormat();
  // Settled tabs store only the total; unpriced items' shares are recomputed the way they were written.
  const shares = useMemo(() => {
    if (tab.status !== 'settled' || !tab.paidPaise) return null;
    try {
      const entries = tabItems(tab.bills);
      const amounts = spreadTab(tab.paidPaise, entries.map((e) => e.item));
      return new Map(entries.map((e, i) => [e.item, amounts[i]!]));
    } catch {
      return null;
    }
  }, [tab]);

  if (tab.bills.length === 0) return null;
  return (
    <ul className="space-y-2">
      {[...tab.bills].reverse().map((bill) => (
        <li
          key={bill.id}
          className={`rounded-2xl bg-white p-3 ring-1 ${bill.id === editingId ? 'ring-2 ring-brand-600' : 'ring-slate-200'}`}
        >
          <div className="flex items-baseline gap-2">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-medium">{formatDate(bill.date, dateFormat)}</span>
              {bill.time && <span className="text-slate-500"> · {formatTime(bill.time)}</span>}
              {bill.label && <span className="text-slate-500"> · {bill.label}</span>}
            </p>
            <span className="tabular text-sm font-medium">{formatPaise(pricedTotal(bill.items))}</span>
          </div>
          <ul className="mt-1.5 space-y-0.5">
            {bill.items.map((item, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="min-w-0 flex-1 whitespace-pre-line text-slate-700">
                  {item.name} <span className="text-xs text-slate-400">{categoryInfo(item.category).label}</span>
                </span>
                {item.pricePaise !== null ? (
                  <span className="tabular shrink-0 text-slate-600">{formatPaise(item.pricePaise)}</span>
                ) : shares?.has(item) ? (
                  <span className="tabular shrink-0 text-slate-500">{formatPaise(shares.get(item)!)} · share</span>
                ) : (
                  <span className="shrink-0 text-xs text-slate-400">no price</span>
                )}
              </li>
            ))}
          </ul>
          {open && bill.id !== editingId && (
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
  const [paidRaw, setPaidRaw] = useState('');
  const [endDate, setEndDate] = useState(maxDate(localDateString(), lastBill));
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [splitWith, setSplitWith] = useState<string[] | null>(null);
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
              className="min-h-11 rounded-full px-3 text-sm ring-1 ring-slate-300 aria-pressed:bg-brand-600 aria-pressed:text-white aria-pressed:ring-brand-600"
            >
              {m.id === me ? 'You' : m.name}
            </button>
          ))}
        </div>
      </div>

      {preview?.error && <ErrorNote>{preview.error}</ErrorNote>}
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
