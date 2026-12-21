import { useId, useState, type FormEvent } from 'react';
import type { DateFormat, InsightRange, RangeExpense } from '@app/shared';
import { formatDate, formatTime, rangeIndices, stepAtOrAfter, stepAtOrBefore } from '@app/shared';
import { Button, Card, Field, Input } from '../../components/ui.js';
import { DateField } from '../../components/DateField.js';
import './time-range.css';

export type RangeStep = RangeExpense & { description: string };

/** Over this many expenses, day marks under the track would just be noise. */
const MAX_DAY_MARKS = 400;

/** Where a stop sits on the track, as CSS: the thumb's centre travels 22px in from each end. */
function trackAt(index: number, max: number): string {
  const fraction = max === 0 ? 0 : index / max;
  return `calc(22px + (100% - 44px) * ${fraction})`;
}

function whenOf(step: RangeStep, dateFormat: DateFormat): string {
  const time = formatTime(step.time);
  return time ? `${formatDate(step.date, dateFormat)}, ${time}` : formatDate(step.date, dateFormat);
}

/**
 * The stretch of time the page covers. The slider's stops are the expenses
 * themselves, oldest to newest, so either end can stop between two expenses
 * on the same day. "Exact times" sets the ends by date and time instead.
 */
export function TimeRange({
  steps,
  range,
  onChange,
  dateFormat,
}: {
  /** Spending expenses in order; see rangeSteps. */
  steps: readonly RangeStep[];
  range: InsightRange | null;
  onChange: (range: InsightRange | null) => void;
  dateFormat: DateFormat;
}) {
  const [lo, hi] = rangeIndices(steps, range);
  const max = steps.length - 1;
  const whole = lo === 0 && hi === max;
  const [exactOpen, setExactOpen] = useState(false);
  const id = useId();

  if (steps.length < 2) return null;

  const first = steps[lo]!;
  const last = steps[hi]!;
  const selected = hi - lo + 1;

  const set = (nextLo: number, nextHi: number) => {
    if (nextLo === 0 && nextHi === max) onChange(null);
    else onChange({ fromId: steps[nextLo]!.id, toId: steps[nextHi]!.id });
  };

  // Equal thumbs at the far right: only the start can move, so it goes on top.
  const startOnTop = lo === hi && lo > max / 2;
  const dayMarks =
    steps.length <= MAX_DAY_MARKS ? steps.flatMap((s, i) => (i > 0 && s.date !== steps[i - 1]!.date ? [i] : [])) : [];

  return (
    <Card className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold text-slate-900">Time range</h2>
        <p className="tabular text-sm text-slate-500" aria-live="polite">
          {whole ? `All ${steps.length} expenses` : `${selected} of ${steps.length} expenses`}
        </p>
      </div>

      <div className="flex items-start justify-between gap-4 text-sm">
        <Boundary label="From" step={first} dateFormat={dateFormat} />
        <Boundary label="To" step={last} dateFormat={dateFormat} alignEnd />
      </div>

      <div className="time-range">
        <span aria-hidden className="absolute inset-x-[22px] top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
        {dayMarks.map((i) => (
          <span
            key={i}
            aria-hidden
            className="absolute top-[calc(50%+7px)] h-1.5 w-px bg-slate-300"
            // Between the last stop of one day and the first of the next.
            style={{ left: trackAt(i - 0.5, max) }}
          />
        ))}
        <span
          aria-hidden
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-brand-600"
          style={{ left: trackAt(lo, max), right: `calc(100% - ${trackAt(hi, max)})` }}
        />
        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={lo}
          aria-label="Start of the range"
          aria-valuetext={`${whenOf(first, dateFormat)}, ${first.description}`}
          style={{ zIndex: startOnTop ? 2 : 1 }}
          onChange={(e) => set(Math.min(Number(e.target.value), hi), hi)}
        />
        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={hi}
          aria-label="End of the range"
          aria-valuetext={`${whenOf(last, dateFormat)}, ${last.description}`}
          style={{ zIndex: startOnTop ? 1 : 2 }}
          onChange={(e) => set(lo, Math.max(Number(e.target.value), lo))}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          className="px-3"
          aria-expanded={exactOpen}
          aria-controls={`${id}-exact`}
          onClick={() => setExactOpen((open) => !open)}
        >
          {exactOpen ? 'Hide exact times' : 'Set exact times'}
        </Button>
        {!whole && (
          <Button type="button" variant="secondary" className="ml-auto px-4" onClick={() => onChange(null)}>
            Show all
          </Button>
        )}
      </div>

      {exactOpen && (
        <ExactRange
          key={`${first.id}-${last.id}`}
          formId={`${id}-exact`}
          steps={steps}
          first={first}
          last={last}
          onApply={(nextLo, nextHi) => set(nextLo, nextHi)}
        />
      )}
    </Card>
  );
}

function Boundary({
  label,
  step,
  dateFormat,
  alignEnd = false,
}: {
  label: string;
  step: RangeStep;
  dateFormat: DateFormat;
  alignEnd?: boolean;
}) {
  return (
    <div className={`min-w-0 flex-1 ${alignEnd ? 'text-right' : ''}`}>
      <p className="text-xs font-medium tracking-[0.14em] text-slate-500 uppercase">{label}</p>
      <p className="tabular font-semibold text-slate-900">{whenOf(step, dateFormat)}</p>
      <p className="truncate text-slate-500">{step.description || 'Untitled expense'}</p>
    </div>
  );
}

/** Date and optional time for each end; the range snaps to the expenses inside. */
function ExactRange({
  formId,
  steps,
  first,
  last,
  onApply,
}: {
  formId: string;
  steps: readonly RangeStep[];
  first: RangeStep;
  last: RangeStep;
  onApply: (lo: number, hi: number) => void;
}) {
  const [fromDate, setFromDate] = useState(first.date);
  const [fromTime, setFromTime] = useState(first.time ?? '');
  const [toDate, setToDate] = useState(last.date);
  const [toTime, setToTime] = useState(last.time ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!fromDate || !toDate) {
      setProblem('Pick both dates.');
      return;
    }
    const lo = stepAtOrAfter(steps, { date: fromDate, time: fromTime || null });
    const hi = stepAtOrBefore(steps, { date: toDate, time: toTime || null });
    if (lo === -1 || hi === -1 || lo > hi) {
      setProblem('No expenses fall between those times.');
      return;
    }
    setProblem(null);
    onApply(lo, hi);
  };

  return (
    <form id={formId} onSubmit={submit} className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 sm:grid-cols-[1fr_auto_1fr_auto]">
        <Field label="From date">
          <DateField value={fromDate} onChange={setFromDate} label="From date" />
        </Field>
        <Field label="From time (optional)">
          <Input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
        </Field>
        <Field label="To date">
          <DateField value={toDate} onChange={setToDate} label="To date" />
        </Field>
        <Field label="To time (optional)">
          <Input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-slate-500">
        Without a time, a date covers the whole day. Expenses with no time of their own count at the moment they
        were added, or at the start of their day if added later.
      </p>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      <Button type="submit" className="w-full sm:w-auto">
        Apply
      </Button>
    </form>
  );
}
