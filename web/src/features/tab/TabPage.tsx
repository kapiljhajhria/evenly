import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  formatDate, formatPaise, localDateString, MAX_TAB_DAYS, MAX_TAB_ITEMS_LENGTH, paiseToDecimalString,
  parseRupeesToPaise, spreadTab, upsertTabDay,
} from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Button, Card, ErrorNote, Field, FullPageSpinner, Input } from '../../components/ui.js';
import { deleteTab, saveTabDays, settleTab, useTabs, type TabWithId } from './api.js';

const BOX = 'w-full rounded-xl border-0 bg-white p-3 text-base ring-1 ring-slate-300/80 outline-none placeholder:text-slate-400 transition hover:ring-slate-400 focus:ring-2 focus:ring-brand-600';

export function TabPage() {
  const { id: groupId, tabId } = useParams<{ id: string; tabId: string }>();
  const { user } = useAuth();
  const { group, loading } = useGroup(groupId);
  const { tabs, loading: tabsLoading } = useTabs(groupId);
  const dateFormat = useDisplayDateFormat();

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
  // Settled tabs store only the total; the spread is recomputed the same way it was written.
  const settledAmounts = tab.status === 'settled' && tab.paidPaise ? safeSpread(tab.paidPaise, tab) : null;

  return (
    <AppShell title={tab.name} back={`/group/${groupId}/tabs`}>
      {tab.status === 'settled' && (
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-100">
          Settled for {formatPaise(tab.paidPaise ?? 0)}. Each day is now an expense in the group.
        </p>
      )}

      {open && <DayForm groupId={groupId} tab={tab} />}

      {tab.days.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {tab.days.map((day, i) => (
            <li key={day.date} className="flex items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{formatDate(day.date, dateFormat)}</p>
                <p className="text-sm whitespace-pre-line text-slate-600">{day.items}</p>
              </div>
              <div className="shrink-0 text-right text-sm">
                {day.pricePaise !== null ? (
                  <span className="tabular">{formatPaise(day.pricePaise)}</span>
                ) : settledAmounts ? (
                  <span className="tabular text-slate-500">{formatPaise(settledAmounts[i]!)}</span>
                ) : (
                  <span className="text-xs text-slate-400">no price</span>
                )}
                {open && (
                  <button
                    type="button"
                    onClick={() => void saveTabDays(groupId, tab.id, tab.days.filter((d) => d.date !== day.date))}
                    className="block w-full pt-1 text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && tab.days.length > 0 && <SettleCard groupId={groupId} tab={tab} uid={user.uid} />}

      {open && tab.createdBy === user.uid && <DeleteTab groupId={groupId} tabId={tab.id} />}
    </AppShell>
  );
}

function safeSpread(paidPaise: number, tab: TabWithId): number[] | null {
  try {
    return spreadTab(paidPaise, tab.days);
  } catch {
    return null;
  }
}

/** Picking a date that is already logged loads it, so saving edits that day. */
function DayForm({ groupId, tab }: { groupId: string; tab: TabWithId }) {
  const [date, setDate] = useState(localDateString());
  const existing = tab.days.find((d) => d.date === date);
  const [items, setItems] = useState(existing?.items ?? '');
  const [priceRaw, setPriceRaw] = useState(existing?.pricePaise ? paiseToDecimalString(existing.pricePaise) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickDate = (value: string) => {
    setDate(value);
    const day = tab.days.find((d) => d.date === value);
    setItems(day?.items ?? '');
    setPriceRaw(day?.pricePaise ? paiseToDecimalString(day.pricePaise) : '');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const pricePaise = priceRaw.trim() ? parseRupeesToPaise(priceRaw) : null;
    if (pricePaise !== null && pricePaise <= 0) return setError('The price must be above zero, or left empty.');
    if (priceRaw.trim() && pricePaise === null) return setError('That price is not a valid amount.');
    if (!existing && tab.days.length >= MAX_TAB_DAYS) return setError(`A tab holds at most ${MAX_TAB_DAYS} days.`);
    setBusy(true);
    setError(null);
    try {
      await saveTabDays(groupId, tab.id, upsertTabDay(tab.days, { date, items: items.trim(), pricePaise }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Day">
          <DateField value={date} onChange={pickDate} required />
        </Field>
        <Field label="What you had">
          <textarea
            value={items}
            onChange={(e) => setItems(e.target.value)}
            maxLength={MAX_TAB_ITEMS_LENGTH}
            rows={3}
            required
            className={BOX}
            placeholder="Breakfast, 2 coffees, dinner thali, 1 beer"
          />
        </Field>
        <Field label="That day's bill (₹, optional)" hint="Leave empty if you don't know. It gets a share of the rest when you settle.">
          <Input inputMode="decimal" value={priceRaw} onChange={(e) => setPriceRaw(e.target.value)} placeholder="0.00" />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" busy={busy} disabled={!items.trim()} className="w-full">
          {existing ? 'Update this day' : 'Add day'}
        </Button>
      </form>
    </Card>
  );
}

function SettleCard({ groupId, tab, uid }: { groupId: string; tab: TabWithId; uid: string }) {
  const navigate = useNavigate();
  const { members } = useMembers(groupId);
  const me = members.find((m) => m.uid === uid)?.id ?? '';
  const [paidRaw, setPaidRaw] = useState('');
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [splitWith, setSplitWith] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateFormat = useDisplayDateFormat();

  // Default: you paid it and it was all yours.
  const payer = paidBy ?? me;
  const sharers = splitWith ?? (me ? [me] : []);
  const paidPaise = parseRupeesToPaise(paidRaw);
  const preview = useMemo(() => {
    if (!paidPaise) return null;
    try {
      return { amounts: spreadTab(paidPaise, tab.days), error: null };
    } catch (err) {
      return { amounts: null, error: (err as Error).message };
    }
  }, [paidPaise, tab.days]);

  const toggle = (memberId: string) =>
    setSplitWith(sharers.includes(memberId) ? sharers.filter((id) => id !== memberId) : [...sharers, memberId]);

  const settle = async () => {
    if (!paidPaise || !preview?.amounts) return;
    if (!window.confirm(`Record ${tab.days.length} expenses totalling ${formatPaise(paidPaise)}? The tab then closes.`)) return;
    setBusy(true);
    setError(null);
    try {
      await settleTab({ groupId, tab, paidPaise, paidBy: payer, splitWith: sharers, uid });
      navigate(`/group/${groupId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3">
      <p className="font-display text-lg font-semibold">Settle the tab</p>
      <Field label="Total you paid (₹)">
        <Input inputMode="decimal" value={paidRaw} onChange={(e) => setPaidRaw(e.target.value)} placeholder="0.00" />
      </Field>
      <Field label="Paid by">
        <select value={payer} onChange={(e) => setPaidBy(e.target.value)} className={`min-h-11 ${BOX} py-0`}>
          <option value="" disabled>Choose</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (you)` : m.name}</option>
          ))}
        </select>
      </Field>
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-slate-700">Split each day equally between</p>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={sharers.includes(m.id)}
              onClick={() => toggle(m.id)}
              className="min-h-9 rounded-full px-3 text-sm ring-1 ring-slate-300 aria-pressed:bg-brand-600 aria-pressed:text-white aria-pressed:ring-brand-600"
            >
              {m.id === me ? 'You' : m.name}
            </button>
          ))}
        </div>
      </div>

      {preview?.error && <ErrorNote>{preview.error}</ErrorNote>}
      {preview?.amounts && (
        <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          {tab.days.map((day, i) => (
            <li key={day.date} className="flex justify-between gap-3">
              <span>{formatDate(day.date, dateFormat)}</span>
              <span className={`tabular ${day.pricePaise === null ? 'text-slate-500' : ''}`}>
                {formatPaise(preview.amounts![i]!)}
                {day.pricePaise === null && ' · share'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <ErrorNote>{error}</ErrorNote>
      <Button
        onClick={settle}
        busy={busy}
        disabled={!preview?.amounts || !payer || sharers.length === 0}
        className="w-full"
      >
        Settle and add {tab.days.length} {tab.days.length === 1 ? 'expense' : 'expenses'}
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
        if (!window.confirm('Delete this tab and every day logged in it?')) return;
        await deleteTab(groupId, tabId);
        navigate(`/group/${groupId}/tabs`, { replace: true });
      }}
      className="text-sm text-red-600 hover:underline"
    >
      Delete tab
    </button>
  );
}
