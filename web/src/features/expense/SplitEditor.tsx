import { useEffect, useMemo, useState } from 'react';
import type { SplitInput, SplitType, WithId, Member, Money } from '@app/shared';
import {
  basisPointsToPercentString,
  computeSplits,
  parsePercentToBasisPoints,
  SplitError,
} from '@app/shared';
import type { Timestamp } from 'firebase/firestore';
import { ErrorNote, Heading, Input, Segmented } from '../../components/ui.js';
import { usePersonStyle } from '../../components/people.js';
import { BarName } from '../../components/SplitBars.js';
import { useMoney } from '../../lib/money.js';

const SPLIT_LABELS: Record<SplitType, string> = {
  equal: 'Equal',
  amount: 'Amount',
  percent: 'Percent',
  portions: 'Portions',
};

export interface SplitEditorProps {
  members: WithId<Member<Timestamp>>[];
  amountPaise: number;
  splitType: SplitType;
  /** memberId -> raw input. Absent means "not part of this expense". */
  value: Record<string, number>;
  onSplitTypeChange: (type: SplitType) => void;
  onChange: (next: Record<string, number>) => void;
  /** For a group's usual split: portions and nothing else, with no amount to share out. */
  portionsOnly?: boolean;
}

/**
 * Live split preview driven by the exact same `computeSplits` the server
 * validates against, so what the user sees is what gets stored — remainder
 * paise included.
 */
export function SplitEditor({
  members,
  amountPaise,
  splitType,
  value,
  onSplitTypeChange,
    onChange,
  portionsOnly = false,
}: SplitEditorProps) {
  const money = useMoney();
  const personStyle = usePersonStyle();
  const included = members.filter((m) => m.id in value);

  const { preview, error } = useMemo(() => {
    if (amountPaise <= 0 || included.length === 0) return { preview: null, error: null };
    const inputs: SplitInput[] = included.map((m) => ({ memberId: m.id, input: value[m.id] ?? 0 }));
    try {
      const splits = computeSplits(amountPaise, splitType, inputs);
      return { preview: Object.fromEntries(splits.map((s) => [s.memberId, s.owedPaise])), error: null };
    } catch (err) {
      return { preview: null, error: err instanceof SplitError ? err.message : (err as Error).message };
    }
  }, [amountPaise, splitType, value, included]);

  const toggle = (memberId: string) => {
    const next = { ...value };
    if (memberId in next) delete next[memberId];
    else next[memberId] = splitType === 'portions' || splitType === 'equal' ? 1 : 0;
    onChange(next);
  };

  const format = useMemo<CellFormat>(
    () =>
      splitType === 'amount'
        ? { show: blankZero(money.input), parse: money.parse, inputMode: money.digits > 0 ? 'decimal' : 'numeric' }
        : FORMATS[splitType],
    [splitType, money],
  );

  // A new split type starts from its own sensible values, never the last
  // type's numbers: 1 portion read as 0.01, 500 as 50000%.
  const changeType = (type: SplitType) => {
    onSplitTypeChange(type);
    if (type !== splitType) onChange(startingValues(type, Object.keys(value), amountPaise));
  };

  const typed = Object.values(value).reduce((sum, input) => sum + input, 0);
  const longest = Math.max(1, ...Object.values(preview ?? {}));
  /** How full a bar is. Before there is an amount, by what was typed, so portions already show. */
  const fillOf = (memberId: string): number => {
    if (!(memberId in value)) return 0;
    const part = preview ? (preview[memberId] ?? 0) / longest : (value[memberId] ?? 0) / Math.max(1, ...Object.values(value));
    return Math.max(part * FULL_BAR, part > 0 ? 3 : 0);
  };

  return (
    <section className="space-y-3">
      {!portionsOnly && (
        <>
          <Heading aside={summary(splitType, included.length, amountPaise, typed, preview !== null, money)}>Split</Heading>
          <Segmented
            label="Split type"
            value={splitType}
            options={(Object.keys(SPLIT_LABELS) as SplitType[]).map((type) => [type, SPLIT_LABELS[type]] as const)}
            onChange={changeType}
          />
        </>
      )}

      {splitType === 'portions' && !portionsOnly && (
        <p className="text-sm text-pretty text-slate-500">
          Give someone 2 portions if they’re covering a partner who isn’t in the group.
        </p>
      )}

      <ul className="space-y-1.5">
        {members.map((member) => {
          const isIn = member.id in value;
          const style = personStyle(member.id, member.name);
          const fill = fillOf(member.id);
          return (
            <li key={member.id} className="flex items-center gap-2">
              <label className="relative flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-end overflow-hidden rounded-xl bg-track pr-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600">
                <input
                  type="checkbox"
                  checked={isIn}
                  onChange={() => toggle(member.id)}
                  aria-label={`Include ${member.name}`}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 transition-[width] duration-300 ease-(--ease)"
                  style={{ width: `${fill}%`, background: style.background }}
                />
                {isIn ? (
                  <BarName name={member.name} fill={fill} color={style.color} className="pr-24 pl-3 text-base" />
                ) : (
                  <span className="absolute inset-0 flex items-center truncate pr-24 pl-3 text-base text-slate-500 line-through">
                    {member.name}
                  </span>
                )}
                <span className={`tabular relative text-base ${isIn ? 'font-bold' : 'text-slate-500'}`}>
                  {!isIn ? 'not in it' : preview ? money(preview[member.id] ?? 0) : portionsOnly ? '' : '—'}
                </span>
              </label>

              {isIn && splitType === 'portions' && (
                <Step
                  sign="−"
                  label={`One portion fewer for ${member.name}`}
                  disabled={(value[member.id] ?? 0) <= 1}
                  onClick={() => onChange({ ...value, [member.id]: (value[member.id] ?? 0) - 1 })}
                />
              )}
              {isIn && splitType !== 'equal' && (
                <SplitInputCell
                  // Remount on a type switch: "5.00" rupees is not a percent.
                  key={splitType}
                  value={value[member.id] ?? 0}
                  format={format}
                  onValue={(next) => onChange({ ...value, [member.id]: next })}
                  aria-label={`${SPLIT_LABELS[splitType]} for ${member.name}`}
                  narrow={splitType === 'portions'}
                />
              )}
              {isIn && splitType === 'portions' && (
                <Step
                  sign="+"
                  label={`One portion more for ${member.name}`}
                  onClick={() => onChange({ ...value, [member.id]: (value[member.id] ?? 0) + 1 })}
                />
              )}
            </li>
          );
        })}
      </ul>

      <p className="text-sm text-slate-500">Tap a name to leave them out, or put them back.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}

/** The longest bar's share of the row; the rest is kept for its amount. */
const FULL_BAR = 62;

/** What the heading says at the right: how it stands, or how far it is from adding up. */
function summary(type: SplitType, people: number, amountPaise: number, typed: number, valid: boolean, money: Money): string {
  const who = `${people} ${people === 1 ? 'person' : 'people'}`;
  if (type === 'amount' && amountPaise > 0 && typed !== amountPaise) {
    return typed < amountPaise ? `${money(amountPaise - typed)} left` : `${money(typed - amountPaise)} too much`;
  }
  if (type === 'percent' && typed !== 10_000) {
    const gap = basisPointsToPercentString(Math.abs(10_000 - typed)).replace(/\.?0+$/, '');
    return typed < 10_000 ? `${gap}% left` : `${gap}% too much`;
  }
  if (type === 'equal' && valid) return `${who}, ${money(Math.floor(amountPaise / people))} each`;
  return who;
}

function Step({ sign, label, onClick, disabled }: { sign: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="-mx-1 grid h-12 w-10 shrink-0 place-items-center rounded-xl text-2xl leading-none hover:bg-slate-100 disabled:opacity-35"
    >
      {sign}
    </button>
  );
}

interface CellFormat {
  /** Stored value -> what the box shows when the person is not typing. */
  show: (value: number) => string;
  /** What they typed -> stored value; null for text that is not a number. */
  parse: (text: string) => number | null;
  inputMode: 'decimal' | 'numeric';
}

/** Zero shows as an empty box, so tapping in and typing just works. */
const blankZero = (show: (value: number) => string) => (value: number) => (value === 0 ? '' : show(value));

const FORMATS: Record<Exclude<SplitType, 'amount'>, CellFormat> = {
  percent: { show: blankZero(basisPointsToPercentString), parse: parsePercentToBasisPoints, inputMode: 'decimal' },
  portions: {
    show: String,
    parse: (text) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null),
    inputMode: 'numeric',
  },
  equal: { show: String, parse: () => null, inputMode: 'numeric' },
};

/**
 * Amounts start as everyone's equal share and percents as an equal split of
 * 100%, so the split is already valid and only needs adjusting; portions
 * start at 1 each.
 */
function startingValues(type: SplitType, memberIds: string[], amountPaise: number): Record<string, number> {
  const evenly = (total: number) => {
    if (total <= 0 || memberIds.length === 0) return Object.fromEntries(memberIds.map((id) => [id, 0]));
    const inputs = memberIds.map((memberId) => ({ memberId, input: 1 }));
    return Object.fromEntries(computeSplits(total, 'equal', inputs).map((s) => [s.memberId, s.owedPaise]));
  };
  if (type === 'amount') return evenly(amountPaise);
  // Basis points: 10000 is 100%, shared out exactly like paise.
  if (type === 'percent') return evenly(10_000);
  return Object.fromEntries(memberIds.map((id) => [id, 1]));
}

/** Empty, or a lone decimal mark, while typing: counts as 0 rather than being refused. */
const isBlank = (text: string): boolean => /^\s*[.,]?\s*$/.test(text);

function parseTyped(format: CellFormat, text: string): number | null {
  if (isBlank(text)) return 0;
  const parsed = format.parse(text);
  return parsed !== null && parsed >= 0 ? parsed : null;
}

/**
 * One member's amount, percent or portions box. It keeps the text exactly
 * as typed: re-deriving it from the stored value on every keystroke turned
 * "5" into "5.00" and threw the cursor past the paise. It is only tidied
 * ("5" -> "5.00") on blur, or replaced when the value changes from outside.
 */
function SplitInputCell({
  value,
  format,
  onValue,
  'aria-label': ariaLabel,
  narrow,
}: {
  value: number;
  format: CellFormat;
  onValue: (value: number) => void;
  'aria-label': string;
  narrow: boolean;
}) {
  const [text, setText] = useState(() => format.show(value));

  useEffect(() => {
    setText((current) => (parseTyped(format, current) === value ? current : format.show(value)));
  }, [value, format]);

  return (
    <div className={`shrink-0 ${narrow ? 'w-12' : 'w-24'}`}><Input
      inputMode={format.inputMode}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        const parsed = parseTyped(format, next);
        // Not a number (a letter, a third decimal): leave the box as it was,
        // and the cursor where it was rather than at the end.
        if (parsed === null) {
          const input = event.target;
          const at = Math.max(0, (input.selectionStart ?? next.length) - (next.length - text.length));
          requestAnimationFrame(() => input.setSelectionRange(at, at));
          return;
        }
        setText(next);
        if (parsed !== value) onValue(parsed);
      }}
      onBlur={() => setText(format.show(value))}
      aria-label={ariaLabel}
      className={`tabular font-semibold ${narrow ? 'px-1 text-center' : 'text-right'}`}
    /></div>
  );
}
