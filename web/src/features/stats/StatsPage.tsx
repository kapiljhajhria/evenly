import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { CategorySpend, CityVisit, DateFormat, JourneyStop, MonthSpend, MyExpense, Place, TripDays, TripStats } from '@app/shared';
import {
  categoryInfo,
  citiesVisited,
  computeInsights,
  computePlaces,
  daysWithin,
  DEFAULT_CURRENCY,
  formatDate,
  groupCurrency,
  ME,
  monthlyAverage,
  monthlySpending,
  myShare,
  sharePercent,
  timeAway,
  tripDays,
  tripStats,
  UNCATEGORIZED,
} from '@app/shared';
import { AppShell, ChevronIcon } from '../../components/Layout.js';
import { Button, Card, EmptyState, ErrorNote, Loading,
} from '../../components/ui.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useMyExpenses } from '../../hooks/useMyExpenses.js';
import { useMyGroups } from '../../hooks/useMyGroups.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { CategoryBreakdown, SectionTitle, Stat } from '../insights/parts.js';
import { MapSlot } from '../insights/PlacesSection.js';
import { SceneTile } from '../moments/SceneTile.js';
import { sceneFor } from '../moments/scenes.js';
import { useCities } from './cities.js';
import { ShareCard } from './ShareCard.js';
import { TimeAway } from './TimeAway.js';
import { useTripChoices } from './tripChoices.js';
import { currencyLabel } from '../../lib/currencies.js';
import { CurrencyProvider, useMoney } from '../../lib/money.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (month: string): string => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString(navigator.language)} ${n === 1 ? one : many}`;
const kilometres = (metres: number): string => `${Math.round(metres / 1000).toLocaleString(navigator.language)} km`;

function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * You, across every group: what you spent and when, trip by trip, on what,
 * and where. "Spent" is your share, whoever paid — the same as in a group's
 * insights. Only you see this; it is worked out on your device.
 */
export function StatsPage() {
  const { user } = useAuth();
  const online = useOnline();
  const { groups: allGroups, loading: groupsLoading, error } = useMyGroups(user?.uid);
  const groups = useMemo(() => allGroups.filter(({ group }) => group.status !== 'deleted'), [allGroups]);
  const { expenses, loading, missing } = useMyExpenses(groups);

  // Amounts in different currencies are never added up: one at a time, most used first.
  const currencies = useMemo(() => {
    const byGroup = new Map(groups.map(({ group }) => [group.id, groupCurrency(group)]));
    const found = new Map<string, MyExpense[]>();
    for (const e of expenses) {
      const currency = byGroup.get(e.groupId) ?? DEFAULT_CURRENCY;
      found.set(currency, [...(found.get(currency) ?? []), e]);
    }
    return [...found].filter(([, list]) => list.some((e) => myShare(e) > 0)).sort((a, b) => b[1].length - a[1].length);
  }, [groups, expenses]);
  // Days need no currency, and a trip is as long whichever month or category is picked: from everything.
  const choices = useTripChoices();
  const lengths = useMemo(() => tripDays(expenses, choices), [expenses, choices]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [currency, inCurrency] = currencies.find(([c]) => c === chosen) ?? currencies[0] ?? [DEFAULT_CURRENCY, []];
  let body: ReactNode;
  if (groupsLoading || loading) body = online ? <Loading /> : <Offline />;
  else if (currencies.length > 0)
    body = (
      <CurrencyProvider currency={currency}>
        {currencies.length > 1 && (
          <Chips label="Currency" value={currency} options={currencies.map(([c]) => [c, currencyLabel(c)])} onChange={setChosen} />
        )}
        <Stats key={currency} expenses={inCurrency} lengths={lengths} names={Object.fromEntries(groups.map(({ group }) => [group.id, group.name]))} />
      </CurrencyProvider>
    );
  else if (!online) body = <Offline />;
  else if (!error && missing === 0)
    body = (
      <EmptyState
        title="Nothing spent yet"
        body="Once you have a share in an expense, you’ll see what you spent, on what, and where."
        action={<Link to="/"><Button>Your groups</Button></Link>}
      />
    );

  return (
    <AppShell title="Your stats" back="/" width="wide">
      <ErrorNote>
        {error?.message ?? (missing > 0 ? `${plural(missing, 'group')} couldn’t be loaded, so these totals are too low.` : null)}
      </ErrorNote>
      {body}
    </AppShell>
  );
}

/** One of a few, in a row that scrolls sideways when it must. */
function Chips<T extends string | null>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {options.map(([option, text]) => (
        <button
          key={option ?? 'all'}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`tabular min-h-11 shrink-0 rounded-btn px-3.5 text-base transition active:scale-[0.97] ${
            value === option ? 'bg-brand-600 font-bold text-on-solid' : 'bg-white ring-1 ring-slate-200 ring-inset hover:ring-slate-400'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Offline() {
  return <EmptyState title="You're offline" body="Your stats will appear as soon as you’re connected again." />;
}

function Stats({ expenses, lengths, names }: { expenses: MyExpense[]; lengths: TripDays[]; names: Record<string, string> }) {
  const money = useMoney();
  const dateFormat = useDisplayDateFormat();
  const today = localToday();
  const years = useMemo(
    () => [...new Set(expenses.filter((e) => myShare(e) > 0).map((e) => e.date.slice(0, 4)))].sort().reverse(),
    [expenses],
  );
  // The latest year with spending; null is all time.
  const [chosenYear, setYear] = useState<string | null | undefined>(undefined);
  const year = chosenYear === undefined || (chosenYear !== null && !years.includes(chosenYear)) ? years[0]! : chosenYear;
  const [month, setMonth] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);

  const inCategory = useMemo(
    () => (category === null ? expenses : expenses.filter((e) => categoryInfo(e.category).key === category)),
    [expenses, category],
  );
  const inPeriod = useMemo(() => {
    const prefix = month ?? year;
    return prefix === null ? expenses : expenses.filter((e) => e.date.startsWith(`${prefix}-`));
  }, [expenses, month, year]);
  const shown = useMemo(
    () => (category === null ? inPeriod : inPeriod.filter((e) => categoryInfo(e.category).key === category)),
    [inPeriod, category],
  );

  const months = useMemo(() => monthlySpending(inCategory, year, today), [inCategory, year, today]);
  const everything = useMemo(() => computeInsights(inPeriod, [ME], { memberId: ME }), [inPeriod]);
  const insights = useMemo(() => computeInsights(shown, [ME], { memberId: ME }), [shown]);
  const trips = useMemo(() => tripStats(shown), [shown]);
  const places = useMemo(() => computePlaces(shown, { memberId: ME }), [shown]);
  const cities = useCities(places.located > 0);
  const visits = useMemo(() => (cities ? citiesVisited(places.places, cities) : null), [cities, places]);

  const period = month ? monthName(month) : (year ?? 'All time');
  const away = useMemo(() => timeAway(lengths, month ?? year), [lengths, month, year]);
  // Days of each trip in the period. Groups that aren't trips have none.
  const onTrip = useMemo(() => new Map(away.trips.map((t) => [t.groupId, daysWithin(t, month ?? year).length])), [away, month, year]);
  const picked = everything.categories.find((c) => c.key === category) ?? null;

  return (
    <div className="space-y-6">
      {years.length > 1 && (
        <Chips
          label="Year"
          value={year}
          options={[...years, null].map((y) => [y, y ?? 'All time'])}
          onChange={(y) => {
            setYear(y);
            setMonth(null);
          }}
        />
      )}

      <section className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <p className="text-base font-semibold">You spent · {period}</p>
          <p className="tabular mt-0.5 text-[clamp(3rem,15vw,4rem)] leading-none font-extrabold tracking-tight">
            {money(insights.totalPaise)}
          </p>
          {(picked || month) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {month && <ClearChip onClick={() => setMonth(null)}>{monthName(month)} only</ClearChip>}
              {category && (
                <ClearChip onClick={() => setCategory(null)}>
                  {picked ? `${picked.emoji} ${picked.label}` : 'One category'} only
                </ClearChip>
              )}
            </div>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:flex sm:gap-x-10">
          {!month && months.length > 1 && <Stat label="A month, on average" value={money.about(monthlyAverage(months, today))} />}
          <Stat label="You paid upfront" value={money(insights.paidPaise)} />
          <Stat label={trips.length === 1 ? 'Group' : 'Groups'} value={String(trips.length)} />
          {places.places.length > 0 && <Stat label={places.places.length === 1 ? 'Place' : 'Places'} value={String(places.places.length)} />}
          {visits && visits.length > 0 && <Stat label={visits.length === 1 ? 'Town or city' : 'Towns and cities'} value={String(visits.length)} />}
        </dl>
      </section>
      <p className="text-sm text-pretty text-slate-500">
        Your share of every expense, whoever paid. Payments between friends aren’t spending. Only you can see this page.
      </p>

      {months.length > 1 && (
        <Card className="space-y-3">
          <SectionTitle title="Month by month" />
          <MonthChart months={months} selected={month} onSelect={(m) => setMonth((now) => (now === m ? null : m))} />
        </Card>
      )}

      <TimeAway away={away} all={lengths} period={month ?? year} periodName={period} names={names} dateFormat={dateFormat} />

      {trips.length > 0 && <Trips trips={trips} onTrip={onTrip} categories={everything.categories} names={names} total={insights.totalPaise} dateFormat={dateFormat} />}

      <section className="space-y-5 border-t border-slate-200 pt-5">
        {category === null && everything.categories.length > 2 && (
          <ul className="grid max-w-2xl grid-cols-3 gap-2.5 sm:gap-4">
            {everything.categories.slice(0, 3).map((c, i) => (
              <li key={c.key} className="min-w-0">
                <SceneTile scene={sceneFor(c.key)} emoji={c.emoji} label={c.label} delayMs={i * 160} compact>
                  <span className="tabular block text-lg font-bold">{money(c.paise)}</span>
                </SceneTile>
              </li>
            ))}
          </ul>
        )}
        <div className="max-w-2xl">
          <CategoryBreakdown
            categories={everything.categories}
            selected={category}
            onSelect={(key) => setCategory((now) => (now === key ? null : key))}
            title={trips.length > 1 ? 'What it went on, all groups together' : 'What it went on'}
          />
        </div>
      </section>

      <Where places={places.places} located={places.located} count={places.count} visits={visits} dateFormat={dateFormat} />

      <Records expenses={shown} days={insights.days} places={places.places} trips={trips} names={names} dateFormat={dateFormat} />

      {category === null && (
        <ShareCard
          period={period}
          totalPaise={insights.totalPaise}
          categories={insights.categories}
          facts={[
            plural(trips.length, 'group'),
            ...(away.days > 0 ? [`${plural(away.days, 'day')} on trips`] : []),
            ...(places.places.length > 0 ? [plural(places.places.length, 'place')] : []),
            ...(visits?.length ? [plural(visits.length, 'town or city', 'towns and cities')] : []),
          ]}
          cities={(visits ?? []).slice(0, 4).map((v) => v.name)}
        />
      )}
    </div>
  );
}

function ClearChip({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-2 rounded-btn bg-amber-50 px-3.5 text-base font-semibold text-amber-900"
    >
      <span className="sr-only">Showing</span>
      {children}
      <span aria-hidden>×</span>
      <span className="sr-only">. Show everything</span>
    </button>
  );
}

// ----------------------------------------------------------------- months

/** One column per month; a tap narrows the whole page to it, another widens it again. */
function MonthChart({ months, selected, onSelect }: { months: MonthSpend[]; selected: string | null; onSelect: (month: string) => void }) {
  const money = useMoney();
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...months.map((m) => m.paise));
  const focus = months.find((m) => m.month === (hover ?? selected));
  const years = new Set(months.map((m) => m.month.slice(0, 4))).size;
  return (
    <div>
      <p className="tabular mb-2 h-6 text-base" aria-live="polite">
        {focus ? (
          <>
            <span className="font-bold">{monthName(focus.month)}</span> · {money(focus.paise)}
          </>
        ) : (
          <span className="text-slate-500">Tap a month to see only that</span>
        )}
      </p>
      <div className="overflow-x-auto" onMouseLeave={() => setHover(null)}>
        <div className="flex justify-around gap-1 sm:gap-2">
          {months.map(({ month, paise }, i) => (
            <button
              key={month}
              type="button"
              disabled={paise === 0}
              aria-pressed={selected === month}
              aria-label={`${monthName(month)}: ${money.full(paise)}`}
              onClick={() => onSelect(month)}
              onMouseEnter={() => setHover(month)}
              onFocus={() => setHover(month)}
              onBlur={() => setHover(null)}
              className="max-w-20 min-w-5 flex-1 text-center disabled:cursor-default"
            >
              <span className="flex h-36 items-end border-b border-slate-200">
                <span
                  className={`block w-full rounded-t-[5px] transition-[height,background-color] ${
                    selected === month ? 'bg-bar' : hover === month ? 'bg-slate-500' : 'bg-(--person-0)'
                  } ${selected && selected !== month ? 'opacity-55' : ''}`}
                  style={{ height: paise === 0 ? 0 : `${Math.max(3, (paise / max) * 100)}%` }}
                />
              </span>
              <span className={`mt-1.5 block text-xs ${selected === month ? 'font-bold' : 'text-slate-500'}`}>
                {/* One letter where twelve must fit on a phone. */}
                <span className="sm:hidden">{MONTHS[Number(month.slice(5)) - 1]![0]}</span>
                <span className="hidden sm:inline">{MONTHS[Number(month.slice(5)) - 1]}</span>
                {years > 1 && <span className="tabular block h-4">{i === 0 || month.endsWith('-01') ? `’${month.slice(2, 4)}` : ''}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ trips

const TOP_TRIPS = 6;

function Trips({ trips, onTrip, categories, names, total, dateFormat }: { trips: TripStats[]; onTrip: Map<string, number>; categories: CategorySpend[]; names: Record<string, string>; total: number; dateFormat: DateFormat }) {
  const money = useMoney();
  const [all, setAll] = useState(false);
  // The colours of the category list below, so the two read as one.
  const colours = new Map(categories.map((c, i) => [c.key, c.key === UNCATEGORIZED ? 'var(--color-slate-400)' : `var(--person-${i % 9})`]));
  const average = total / trips.length;
  const perDay = (trip: TripStats, days: number | undefined) =>
    days === undefined ? [] : [plural(days, 'day'), days > 1 ? `${money.about(trip.paise / days)} a day` : null];
  return (
    <Card className="space-y-4">
      <SectionTitle
        title="Trip by trip"
        hint={trips.length > 1 ? `${plural(trips.length, 'group')}, ${money.about(average)} each on average. Tap one for its insights.` : 'Tap it for its insights.'}
      />
      <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        {(all ? trips : trips.slice(0, TOP_TRIPS)).map((trip) => (
          <li key={trip.groupId}>
            <Link to={`/group/${trip.groupId}/insights`} className="block h-full rounded-xl bg-white p-4 ring-1 ring-slate-200 transition ring-inset hover:ring-slate-400">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="line-clamp-2 text-lg leading-snug font-bold break-words">{names[trip.groupId]}</span>
                  <span className="block text-sm text-slate-500">
                    {trip.firstDate === trip.lastDate
                      ? formatDate(trip.firstDate, dateFormat)
                      : `${formatDate(trip.firstDate, dateFormat)} – ${formatDate(trip.lastDate, dateFormat)}`}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="tabular text-2xl leading-tight font-extrabold">{money(trip.paise)}</span>
                  <ChevronIcon />
                </span>
              </span>
              <span aria-hidden className="mt-3 flex h-3.5 gap-0.5 overflow-hidden rounded-[5px]">
                {trip.categories.map((c) => (
                  <span key={c.key} style={{ flexGrow: c.paise, flexBasis: 0, background: colours.get(c.key) }} />
                ))}
              </span>
              <span className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {trip.categories.slice(0, 3).map((c) => (
                  <span key={c.key} className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: colours.get(c.key) }} />
                    {c.label} <span className="tabular font-semibold">{money(c.paise)}</span>
                  </span>
                ))}
                {trip.categories.length > 3 && <span className="text-slate-500">+{trip.categories.length - 3} more</span>}
              </span>
              <span className="mt-2 block text-sm text-slate-500">
                {[
                  ...perDay(trip, onTrip.get(trip.groupId)),
                  plural(trip.count, 'expense'),
                  trip.places > 0 ? plural(trip.places, 'place') : null,
                  trip.metres >= 1000 ? `${kilometres(trip.metres)} between stops` : null,
                ].filter(Boolean).join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {trips.length > TOP_TRIPS && (
        <button type="button" onClick={() => setAll((v) => !v)} className="min-h-11 text-base font-semibold text-brand-600 underline underline-offset-4">
          {all ? 'Show the latest only' : `Show all ${trips.length}`}
        </button>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ where

const NO_ROUTE: JourneyStop[] | null = null;
const labelOf = (place: Place): string => place.name ?? `Near “${place.topDescription || 'an expense'}”`;
const regions = new Intl.DisplayNames('en', { type: 'region' });
const TOP_CITIES = 8;

function Where({
  places,
  located,
  count,
  visits,
  dateFormat,
}: {
  places: Place[];
  located: number;
  count: number;
  visits: CityVisit[] | null;
  dateFormat: DateFormat;
}) {
  const money = useMoney();
  const [placeKey, setPlace] = useState<string | null>(null);
  const [cityKey, setCity] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const city = visits?.find((v) => v.key === cityKey) ?? null;
  const onMap = useMemo(() => (city ? places.filter((p) => city.placeKeys.includes(p.key)) : places), [city, places]);

  if (count === 0) return null;
  if (located === 0) {
    return (
      <Card>
        <SectionTitle title="Where you’ve been" hint="None of these expenses has a location. Add one to an expense and it shows up here on a map." />
      </Card>
    );
  }
  const countries = new Set(visits?.map((v) => v.country)).size;
  const most = Math.max(1, ...(visits ?? []).map((v) => v.paise));
  return (
    <Card className="space-y-4">
      <SectionTitle
        title="Where you’ve been"
        hint={`${plural(places.length, 'place')}${countries > 1 ? ` in ${countries} countries` : ''} · ${located} of ${plural(count, 'expense')} ${count === 1 ? 'has' : 'have'} a location.`}
      />
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr] lg:gap-8">
        <div className="min-w-0">
          <MapSlot
            places={onMap}
            selectedPlace={onMap.some((p) => p.key === placeKey) ? placeKey : null}
            selectedDay={null}
            onSelectPlace={(key) => setPlace((now) => (now === key ? null : key))}
            labelOf={labelOf}
            journey={NO_ROUTE}
            dateFormat={dateFormat}
          />
        </div>
        {visits && visits.length > 0 && (
          <div className="min-w-0">
            <ol className="divide-y divide-slate-200 border-y border-slate-200">
              {(all ? visits : visits.slice(0, TOP_CITIES)).map((visit) => {
                const on = visit.key === city?.key;
                return (
                  <li key={visit.key}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPlace(null);
                        setCity(on ? null : visit.key);
                      }}
                      className={`w-full py-2.5 text-left transition ${on ? 'bg-track px-2' : ''}`}
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-base font-semibold">
                          {visit.name}
                          {countries > 1 && <span className="font-normal text-slate-500">, {regions.of(visit.country)}</span>}
                        </span>
                        <span className="shrink-0 text-sm text-slate-500">{plural(visit.placeKeys.length, 'place')}</span>
                        <span className="tabular min-w-20 text-right text-lg font-bold">{money(visit.paise)}</span>
                      </span>
                      <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-track">
                        <span className="block h-full rounded-full bg-(--person-0)" style={{ width: `${Math.max(2, (visit.paise / most) * 100)}%` }} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {visits.length > TOP_CITIES && (
              <button type="button" onClick={() => setAll((v) => !v)} className="min-h-11 text-base font-semibold text-brand-600 underline underline-offset-4">
                {all ? 'Show the top ones only' : `Show all ${visits.length}`}
              </button>
            )}
            <p className="pt-2 text-xs text-slate-500">
              The nearest town to each expense. Names from{' '}
              <a href="https://www.geonames.org" target="_blank" rel="noreferrer" className="underline">GeoNames</a>, CC BY 4.0.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- records

function Records({
  expenses,
  days,
  places,
  trips,
  names,
  dateFormat,
}: {
  expenses: MyExpense[];
  days: { date: string; paise: number }[];
  places: Place[];
  trips: TripStats[];
  names: Record<string, string>;
  dateFormat: DateFormat;
}) {
  const money = useMoney();
  const top = <T,>(list: readonly T[], by: (item: T) => number): T | undefined =>
    list.reduce<T | undefined>((best, item) => (best === undefined || by(item) > by(best) ? item : best), undefined);
  const total = days.reduce((sum, d) => sum + d.paise, 0);
  const day = top(days, (d) => d.paise);
  const biggest = top(expenses, myShare);
  const visited = top(places, (p) => p.count);
  const furthest = top(trips, (t) => t.metres);
  const records: { label: string; what: string; detail: string }[] = [];
  if (day && days.length > 1)
    records.push({ label: 'Priciest day', what: formatDate(day.date, dateFormat), detail: `${money(day.paise)}, ${sharePercent(day.paise, total)} of it all` });
  if (biggest && expenses.length > 1)
    records.push({ label: 'Biggest expense', what: biggest.description || 'An expense', detail: `${money(myShare(biggest))} was yours · ${names[biggest.groupId] ?? ''}` });
  if (visited && visited.count > 1)
    records.push({ label: 'Most visited place', what: labelOf(visited), detail: `${plural(visited.count, 'expense')}, ${money(visited.paise)}` });
  if (furthest && furthest.metres >= 10_000)
    records.push({ label: 'Furthest trip', what: names[furthest.groupId] ?? '', detail: `${kilometres(furthest.metres)} in straight lines between stops` });
  if (records.length === 0) return null;
  return (
    <Card className="space-y-4">
      <SectionTitle title="Your records" />
      <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {records.map((r) => (
          <div key={r.label} className="min-w-0">
            <dt className="text-sm text-slate-500">{r.label}</dt>
            <dd className="line-clamp-2 text-lg leading-snug font-bold break-words">{r.what}</dd>
            <dd className="tabular text-sm text-slate-600">{r.detail}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
