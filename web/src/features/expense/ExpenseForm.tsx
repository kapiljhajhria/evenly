import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Timestamp } from 'firebase/firestore';
import type { ExpenseLocation, Member, RecentPlace, SettlementPart, SplitType, WithId } from '@app/shared';
import {
  distanceMetres,
  localDateString,
  PLACE_RADIUS_METRES,
  localTimeString,
  MAX_NOTE_LENGTH,
} from '@app/shared';
import { Button, CONTROL, ErrorNote, Field, Heading, Input, Switch } from '../../components/ui.js';
import { DOCK_BUTTON } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { OFFLINE_HINT, useOnline } from '../../hooks/useOnline.js';
import { SplitEditor } from './SplitEditor.js';
import { LocationField } from './LocationField.js';
import { useLocationCapture } from './useLocation.js';
import { AutoLocationNotice } from './AutoLocationNotice.js';
import { ReceiptField } from '../receipt/ReceiptPicker.js';
import type { EncodedReceipt } from '../receipt/encode.js';
import { PaymentAmountField } from './PaymentAmountField.js';
import { CategoryPicker } from './CategoryPicker.js';
import { parseRows, rowsFrom, type PartRow } from './parts.js';
import { useMoney } from '../../lib/money.js';

export interface ExpenseFormValues {
  description: string;
  note: string;
  date: string;
  time: string;
  location: ExpenseLocation | null;
  /** Always null in settlement mode. */
  category: string | null;
  amountPaise: number;
  paidBy: string;
  splitType: SplitType;
  splitInputs: { memberId: string; input: number }[];
  /** Only ever non-empty when the form was rendered `withReceipt`. */
  receipts: EncodedReceipt[];
  /** Settlement mode only: the transfer breakdown, or null for one amount. */
  parts: SettlementPart[] | null;
  unconfirmed: boolean;
}

export interface ExpenseFormInitial {
  description?: string;
  note?: string | null;
  date?: string;
  time?: string | null;
  location?: ExpenseLocation | null;
  category?: string | null;
  amountPaise?: number;
  paidBy?: string;
  splitType?: SplitType;
  splitValue?: Record<string, number>;
  parts?: SettlementPart[] | null;
  unconfirmed?: boolean;
}

/**
 * Shared by the add and edit screens so the two can never drift.
 *
 * `settlementMode` strips it back to the fields a settlement actually has —
 * a settlement is one line from payer to receiver, so its split is derived
 * from the amount rather than edited.
 *
 * `withReceipt` adds the receipt picker. Only the add screen uses it: on the
 * edit screen the receipt is managed on its own, outside updateExpense.
 */
export function ExpenseForm({
  members,
  myMemberId,
  initial,
  submitLabel,
  settlementMode = false,
  withReceipt = false,
  customCategories = [],
  autoLocate = false,
  recentPlaces = [],
  onSubmit,
}: {
  members: WithId<Member<Timestamp>>[];
  myMemberId: string | null;
  initial?: ExpenseFormInitial;
  submitLabel: string;
  settlementMode?: boolean;
  withReceipt?: boolean;
  /** Custom categories already used in the group, offered as chips. */
  customCategories?: readonly string[];
  /** Find and attach the current location as soon as the form opens. */
  autoLocate?: boolean;
  recentPlaces?: readonly RecentPlace[];
  onSubmit: (values: ExpenseFormValues) => Promise<void>;
}) {
  const money = useMoney();
  const [description, setDescription] = useState(initial?.description ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [category, setCategory] = useState<string | null>(initial?.category ?? null);
  const [amountRaw, setAmountRaw] = useState(
    initial?.amountPaise !== undefined ? money.input(initial.amountPaise) : '',
  );
  const [rows, setRows] = useState<PartRow[]>(() => rowsFrom(initial?.amountPaise, initial?.parts ?? null, money));
  const [date, setDate] = useState(initial?.date ?? localDateString());
  const [time, setTime] = useState(initial?.time ?? localTimeString());
  const [paidBy, setPaidBy] = useState(initial?.paidBy ?? myMemberId ?? members[0]?.id ?? '');
  const [paidByTouched, setPaidByTouched] = useState(false);
  // Right after creating a group, the creator's own slot is still being
  // claimed (joinGroup is the last of three steps), so `myMemberId` can be
  // null on the first render and the default above falls to the first friend.
  // Move to "you" once it is known — unless an edit fixed the payer or the
  // person already picked one.
  useEffect(() => {
    if (!paidByTouched && initial?.paidBy === undefined && myMemberId) setPaidBy(myMemberId);
  }, [myMemberId, paidByTouched, initial?.paidBy]);
  const [splitType, setSplitType] = useState<SplitType>(initial?.splitType ?? 'equal');
  const [splitValue, setSplitValue] = useState<Record<string, number>>(
    initial?.splitValue ?? Object.fromEntries(members.map((m) => [m.id, 1])),
  );
  const [receipts, setReceipts] = useState<EncodedReceipt[]>([]);
  const [unconfirmed, setUnconfirmed] = useState(initial?.unconfirmed ?? false);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const [error, setError] = useState<string | null>(null);

  const locationCapture = useLocationCapture(initial?.location ?? null);
  const { watch, rename, location } = locationCapture;
  useEffect(() => {
    if (autoLocate) watch();
  }, [autoLocate, watch]);
  // Back at a place used before: name it the same, so the map groups them.
  const knownName =
    location && !location.name
      ? recentPlaces.find((p) => p.name && distanceMetres(p, location) <= PLACE_RADIUS_METRES)?.name
      : null;
  useEffect(() => {
    if (knownName) rename(knownName);
  }, [knownName, rename]);
  const payment = useMemo(() => parseRows(rows, money), [rows, money]);
  const typedPaise = useMemo(() => money.parse(amountRaw) ?? 0, [amountRaw, money]);
  const amountPaise = settlementMode ? payment.amountPaise : typedPaise;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        description,
        note,
        date,
        time,
        location: locationCapture.location,
        category: settlementMode ? null : category,
        amountPaise,
        paidBy,
        splitType,
        splitInputs: Object.entries(splitValue).map(([memberId, input]) => ({ memberId, input })),
        receipts: withReceipt ? receipts : [],
        parts: settlementMode ? payment.parts : null,
        unconfirmed: !settlementMode && unconfirmed,
      });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const canSubmit =
    amountPaise > 0 &&
    description.trim() !== '' &&
    paidBy !== '' &&
    !(settlementMode && payment.error) &&
    online &&
    !busy;

  const whatFor = (
    <Field label={settlementMode ? 'Note on this settlement' : 'What was it for?'}>
      <Input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={140}
        required
        autoFocus={settlementMode}
        className="text-lg font-semibold"
      />
    </Field>
  );
  const when = (
    <>
      <Field label="Date">
        <DateField value={date} onChange={setDate} required />
      </Field>
      <Field label="Time">
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </Field>
    </>
  );

  // Most-used first, optional extras last; Save stays at the thumb throughout.
  return (
        <form onSubmit={submit} className="space-y-6">
      <AutoLocationNotice capture={locationCapture} />
      {settlementMode ? (
        <div className="space-y-5">
          {whatFor}
          <PaymentAmountField rows={rows} onChange={setRows} />
          <div className="grid grid-cols-2 gap-3">{when}</div>
        </div>
      ) : (
        <div className="space-y-6 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12 lg:gap-y-6 lg:space-y-0">
          <div className="space-y-5">
            <label className="block">
              <span className="text-sm font-semibold">Amount</span>
              <span className="flex items-baseline border-b-2 border-slate-900 focus-within:border-brand-600">
                {!money.symbolAfter && <CurrencySign symbol={money.symbol} className="mr-0.5" />}
                <input
                  inputMode={money.digits > 0 ? 'decimal' : 'numeric'}
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  placeholder="0"
                  aria-label={`Amount (${money.symbol})`}
                  required
                  autoFocus
                  className={`tabular min-w-0 border-0 bg-transparent p-0 text-[clamp(2.75rem,15vw,3.875rem)] leading-tight font-extrabold tracking-tight outline-none placeholder:text-slate-300 ${
                    // The sign follows the digits as they are typed, not the far edge.
                    money.symbolAfter ? 'field-sizing-content' : 'w-full'
                  }`}
                />
                {money.symbolAfter && <CurrencySign symbol={money.symbol} className="ml-3" />}
              </span>
            </label>

            {whatFor}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_7.5rem]">
              <div className="col-span-2 sm:col-span-1">
                <Field label="Paid by">
                  <select
                    value={paidBy}
                    onChange={(e) => {
                      setPaidByTouched(true);
                      setPaidBy(e.target.value);
                    }}
                    className={`min-h-12 ${CONTROL}`}
                  >
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                        {member.id === myMemberId ? ' (you)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {when}
            </div>
          </div>

          {/* A phone reads split, then category; a laptop has the split alongside both. */}
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <SplitEditor
              members={members}
              amountPaise={amountPaise}
              splitType={splitType}
              value={splitValue}
              onSplitTypeChange={setSplitType}
              onChange={setSplitValue}
            />
          </div>
          <CategoryPicker value={category} onChange={setCategory} custom={customCategories} />
        </div>
      )}

      <div className="space-y-5 border-t-2 border-slate-900 pt-5">
        <Heading aside="optional">More details</Heading>

        {/* Not a <Field>: that is a <label>, and a label forwards every click
            inside it to its first control — the name box or a button here. */}
        <div className="space-y-1.5">
          <span className="block text-sm font-semibold">Where it happened</span>
          <span className="block text-xs text-pretty text-slate-500">
            The place of the expense itself — the restaurant, the hotel, the pump — not where you were when you paid or
            recorded it. It feeds the map and the route on the Insights page.
          </span>
          <LocationField capture={locationCapture} category={settlementMode ? null : category} recent={recentPlaces} />
        </div>

        <Field label="Notes" hint="Anything worth remembering about this expense.">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_NOTE_LENGTH}
            rows={3}
            className={`${CONTROL} py-3`}
            placeholder="Dev covered the tip separately…"
          />
        </Field>

        {withReceipt && !settlementMode && <ReceiptField value={receipts} onChange={setReceipts} />}

        {!settlementMode && (
          <label
            className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl transition ${
              unconfirmed ? 'bg-amber-50 p-3.5 text-amber-900' : ''
            }`}
          >
            <span className="text-sm">
              <span className="block text-base font-semibold text-pretty">
                Not sure who paid or how it is split? Mark as not confirmed
              </span>
              <span className={`block text-pretty ${unconfirmed ? '' : 'text-slate-500'}`}>
                It still counts in balances, but is marked in yellow until someone confirms it. Others can comment on
                it, so you can fix it later. Say what is unclear in Notes.
              </span>
            </span>
            <Switch checked={unconfirmed} onChange={setUnconfirmed} label="Mark as not confirmed" />
          </label>
        )}
      </div>

      {/* Save, docked: errors sit just above it, where the tap was. */}
      <div className="vt-dock sticky bottom-0 z-20 -mx-4 space-y-2 border-t border-slate-200 bg-paper px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:mx-0 sm:px-0">
        
        <ErrorNote>{error}</ErrorNote>
        {!online && <p className="text-sm text-slate-500">{OFFLINE_HINT}</p>}
        <Button type="submit" busy={busy} disabled={!canSubmit} className={`vt-action ${DOCK_BUTTON} lg:max-w-72`}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** As big as the digits when it is a single sign; "CHF" and "F CFA" leave them the room. */
function CurrencySign({ symbol, className }: { symbol: string; className: string }) {
  const size = symbol.length > 2 ? 'text-[clamp(1.25rem,6vw,1.75rem)]' : 'text-[clamp(2.75rem,15vw,3.875rem)]';
  return (
    <span aria-hidden className={`tabular shrink-0 leading-none font-extrabold ${size} ${className}`}>
      {symbol}
    </span>
  );
}
