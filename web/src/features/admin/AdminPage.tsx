import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { formatDate, formatDateTimeOf, usageDay, type UsageStats } from '@app/shared';
import { AppShell } from '../../components/Layout.js';
import { Button, Card, ErrorNote, Loading } from '../../components/ui.js';
import { functions } from '../../lib/firebase.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { Bar, SectionTitle, Stat } from '../insights/parts.js';

const usageStats = httpsCallable<void, UsageStats>(functions, 'usageStats');
const number = (n: number): string => n.toLocaleString(navigator.language);
const people = (n: number): string => `${number(n)} ${n === 1 ? 'person' : 'people'}`;
const regions = new Intl.DisplayNames(['en'], { type: 'region' });

/** How much Evenly is used: totals only, and only for an admin (see functions/src/usage.ts). */
export function AdminPage() {
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setStats((await usageStats()).data);
    } catch (err) {
      setError((err as Error).message || 'Could not load the numbers. Try again.');
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <AppShell title="Usage" back="/settings" width="wide">
      <ErrorNote>{error}</ErrorNote>
      {stats ? <Usage stats={stats} /> : busy && <Loading />}
      {(stats || error) && (
        <Button variant="secondary" busy={busy} onClick={() => void load()}>
          {error ? 'Try again' : 'Refresh'}
        </Button>
      )}
    </AppShell>
  );
}

function Usage({ stats }: { stats: UsageStats }) {
  const dateFormat = useDisplayDateFormat();
  const { users, groups, expenses, payments, visits, weeks } = stats;
  const day = (ms: number) => formatDate(usageDay(ms), dateFormat);
  const weekly = (key: 'users' | 'groups' | 'entries') =>
    weeks.map((w) => ({ key: String(w.startMs), label: `Week from ${day(w.startMs)}`, value: w[key] }));
  const countryMax = Math.max(1, ...visits.countries.map((c) => c.people));
  const often = Math.max(1, ...visits.frequency.map((f) => f.people));

  return (
    <div className="space-y-6">
      <section>
        <p className="text-base font-semibold">People signed up</p>
        <p className="tabular mt-0.5 text-[clamp(3rem,15vw,4rem)] leading-none font-extrabold tracking-tight">{number(users.total)}</p>
        <p className="mt-1 text-base text-slate-600">{number(users.last30)} of them in the last 30 days</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
          <Stat label="Open groups" value={number(groups.active)} />
          <Stat label="Closed groups" value={number(groups.closed)} />
          {groups.deleted > 0 && <Stat label="Deleted groups" value={number(groups.deleted)} />}
          <Stat label="Groups made, 30 days" value={number(groups.last30)} />
          <Stat label="Expenses" value={number(expenses.total)} />
          <Stat label="Expenses, 30 days" value={number(expenses.last30)} />
          <Stat label="Payments" value={number(payments.total)} />
        </dl>
        <p className="mt-4 text-sm text-pretty text-slate-500">
          As of {formatDateTimeOf(new Date(stats.atMs), dateFormat)}. Groups removed for good are no longer counted, nor
          are their expenses.
        </p>
      </section>

      <Card className="space-y-4">
        <SectionTitle
          title="People using it"
          hint="Everyone who opened the app while signed in, once a day each. Counted from the day this page was released."
        />
        <dl className="flex gap-x-10">
          <Stat label="Today" value={number(visits.today)} />
          <Stat label="7 days" value={number(visits.week)} />
          <Stat label="30 days" value={number(visits.month)} />
        </dl>
        <Columns
          rows={visits.daily.map((d) => ({ key: d.day, label: formatDate(d.day, dateFormat), value: d.people }))}
          unit={people}
        />
      </Card>

      <div className="grid gap-8 border-t border-slate-200 pt-6 lg:grid-cols-2 lg:gap-10">
        <section className="space-y-4">
          <SectionTitle title="How regularly" hint="On how many of the last 30 days each person opened it." />
          <ul className="space-y-3">
            {visits.frequency.map((f) => (
              <Row
                key={f.from}
                label={f.to === 1 ? 'Just one day' : f.to === 30 ? `${f.from} days or more` : `${f.from} to ${f.to} days`}
                value={f.people}
                max={often}
              />
            ))}
          </ul>
        </section>
        <section className="space-y-4">
          <SectionTitle title="Where they are" hint="People seen in the last 90 days, by their device’s time zone." />
          {visits.countries.length === 0 ? (
            <p className="text-sm text-slate-500">Nobody counted yet.</p>
          ) : (
            <ul className="space-y-3">
              {visits.countries.map((c) => (
                <Row key={c.country ?? ''} label={c.country ? (regions.of(c.country) ?? c.country) : 'Unknown'} value={c.people} max={countryMax} />
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-8 border-t border-slate-200 pt-6 lg:grid-cols-3 lg:gap-10">
        <section className="space-y-2">
          <SectionTitle title="New people, by week" />
          <Columns rows={weekly('users')} unit={people} />
        </section>
        <section className="space-y-2">
          <SectionTitle title="New groups, by week" />
          <Columns rows={weekly('groups')} unit={(n) => `${number(n)} ${n === 1 ? 'group' : 'groups'}`} />
        </section>
        <section className="space-y-2">
          <SectionTitle title="Expenses and payments added, by week" />
          <Columns rows={weekly('entries')} unit={(n) => `${number(n)} added`} />
        </section>
      </div>
    </div>
  );
}

function Row({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <li>
      <span className="flex items-baseline justify-between gap-3 text-base">
        <span className="min-w-0 truncate font-semibold">{label}</span>
        <span className="tabular text-lg font-bold">{number(value)}</span>
      </span>
      <Bar fraction={value / max} color="var(--person-0)" />
    </li>
  );
}

/** A column per day or week. The line above reads out the one pointed at, or the latest. */
function Columns({ rows, unit }: { rows: { key: string; label: string; value: number }[]; unit: (n: number) => string }) {
  const [at, setAt] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const focus = rows.find((r) => r.key === at) ?? rows.at(-1)!;
  return (
    <div>
      <p className="tabular mb-2 text-base">
        <span className="font-bold">{unit(focus.value)}</span> · <span className="text-slate-600">{focus.label}</span>
      </p>
      <ul className="flex" onMouseLeave={() => setAt(null)}>
        {rows.map((r) => (
          <li key={r.key} className="min-w-0 flex-1">
            <button
              type="button"
              aria-label={`${r.label}: ${unit(r.value)}`}
              onClick={() => setAt(r.key)}
              onMouseEnter={() => setAt(r.key)}
              onFocus={() => setAt(r.key)}
              className="flex h-28 w-full items-end border-b border-slate-200 px-px"
            >
              <span
                className={`block w-full rounded-t-[4px] ${r.key === focus.key ? 'bg-bar' : 'bg-(--person-0)'}`}
                style={{ height: r.value === 0 ? 0 : `${Math.max(3, (r.value / max) * 100)}%` }}
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
