import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DateFormat, Place, PlaceExpense } from '@app/shared';
import {
  computePlaces,
  formatDate,
  journeyStops,
  locationsNeeded,
  mapIsUseful,
  sharePercent,
} from '@app/shared';
import { Card, Heading, Spinner, Switch } from '../../components/ui.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useLazy } from '../../lib/useLazy.js';
import type { PlacesMapProps } from './PlacesMap.js';
import { useMoney } from '../../lib/money.js';

/** The list stays short; the map already shows the long tail. */
const TOP_PLACES = 6;

/**
 * Where the money was spent: a map of spend-sized circles, the top places,
 * and a day strip that frames each day's stops. Only shown once enough
 * expenses carry a location to be a fair picture (see mapIsUseful); before
 * that, a nudge says how many more would do it.
 */
export function PlacesSection({
  expenses,
  memberId,
  category,
  dateFormat,
}: {
  expenses: readonly PlaceExpense[];
  memberId: string | null;
  category: string | null;
  dateFormat: DateFormat;
}) {
  const money = useMoney();
  // Primitives, not a scope object: a fresh object each render would recompute
  // and, through the effect below, wipe the selection on every render.
  const places = useMemo(() => computePlaces(expenses, { memberId, category }), [expenses, memberId, category]);
  const useful = mapIsUseful(places);
  const [selectedPlace, setSelectedPlace] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showRoute, setShowRoute] = useState(false);
  const journey = useMemo(() => journeyStops(places.days), [places.days]);

  // A new scope can drop the selected place or day; start fresh rather than point at nothing.
  useEffect(() => {
    setSelectedPlace(null);
    setSelectedDate(null);
  }, [places]);

  const labelOf = useCallback((place: Place) => place.name ?? `Near “${place.topDescription || 'an expense'}”`, []);

  if (places.located === 0) return null;

  if (!useful) {
    const needed = locationsNeeded(places);
    return (
      <Card className="space-y-1">
        <SectionTitle title="Where it was spent" />
        <p className="text-sm text-slate-500">
          {places.located} of {places.count} expenses here {places.located === 1 ? 'has' : 'have'} a location. Add one to{' '}
          {needed === 1 ? '1 more' : `${needed} more`} and they’ll show up on a map, with what was spent at each place.
        </p>
      </Card>
    );
  }

  const selectedDay = places.days.find((d) => d.date === selectedDate) ?? null;
  const visible = showAll ? places.places : places.places.slice(0, TOP_PLACES);
  const choosePlace = (key: string) => {
    setSelectedDate(null);
    setSelectedPlace((current) => (current === key ? null : key));
  };
  const chooseDay = (date: string | null) => {
    setSelectedPlace(null);
    setSelectedDate(date);
  };

  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <SectionTitle
          title="Where it was spent"
          hint={
            places.located === places.count
              ? `${places.places.length} ${places.places.length === 1 ? 'place' : 'places'}, every expense mapped.`
              : `${places.places.length} ${places.places.length === 1 ? 'place' : 'places'} · ${places.located} of ${places.count} expenses mapped (${money(places.locatedPaise)}).`
          }
        />
        {journey.length >= 2 && (
          <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 text-sm font-semibold">
            Show route
            <Switch checked={showRoute} onChange={setShowRoute} label="Show route" />
          </label>
        )}
      </div>

      <MapSlot
        places={places.places}
        selectedPlace={selectedPlace}
        selectedDay={selectedDay}
        onSelectPlace={choosePlace}
        labelOf={labelOf}
        journey={showRoute ? journey : null}
        dateFormat={dateFormat}
      />

      {places.days.length > 1 && (
        <div role="radiogroup" aria-label="Show one day on the map" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <DayChip on={selectedDate === null} onClick={() => chooseDay(null)}>
            All days
          </DayChip>
          {places.days.map((day) => (
            <DayChip key={day.date} on={selectedDate === day.date} onClick={() => chooseDay(day.date)}>
              {formatDate(day.date, dateFormat)}
              <span className="tabular font-semibold">{money(day.paise)}</span>
            </DayChip>
          ))}
        </div>
      )}

      <ol className="divide-y divide-slate-200 border-y border-slate-200">
        {visible.map((place, index) => {
          const on = selectedPlace === place.key;
          return (
            <li key={place.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => choosePlace(place.key)}
                className={`flex min-h-16 w-full items-center gap-3 py-2.5 text-left transition ${on ? 'bg-track px-2' : ''}`}
              >
                <span className="tabular w-5 shrink-0 text-center text-base font-bold text-slate-500">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{labelOf(place)}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {place.count} {place.count === 1 ? 'expense' : 'expenses'} ·{' '}
                    {place.firstDate === place.lastDate
                      ? formatDate(place.firstDate, dateFormat)
                      : `${formatDate(place.firstDate, dateFormat)} – ${formatDate(place.lastDate, dateFormat)}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="tabular block text-lg font-bold">{money(place.paise)}</span>
                  <span className="tabular block text-sm text-slate-500">{sharePercent(place.paise, places.locatedPaise)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {places.places.length > TOP_PLACES && (
        <button
          type="button"
          onClick={() => setShowAll((all) => !all)}
          className="min-h-11 text-base font-semibold text-brand-600 underline underline-offset-4"
        >
          {showAll ? 'Show top places only' : `Show all ${places.places.length} places`}
        </button>
      )}
    </Card>
  );
}

/**
 * Leaflet arrives on demand, and the tiles need a connection. Either missing
 * leaves the list, which still says where the money went.
 */
export function MapSlot(props: PlacesMapProps) {
  const online = useOnline();
  const { value: MapView, failed } = useLazy(() => import('./PlacesMap.js').then((m) => m.PlacesMap));

  if (!online || failed) {
    return (
      <MapPlaceholder>
        {online ? 'The map couldn’t load. The list below still shows where.' : 'The map needs a connection. The list below still shows where.'}
      </MapPlaceholder>
    );
  }
  if (!MapView) {
    return (
      <MapPlaceholder>
        <Spinner className="size-5" />
      </MapPlaceholder>
    );
  }
  return <MapView {...props} />;
}

function MapPlaceholder({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-72 items-center justify-center rounded-xl bg-track px-6 text-center text-base text-slate-600 sm:h-96">
      {children}
    </div>
  );
}

function DayChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-btn px-3.5 text-base whitespace-nowrap transition active:scale-[0.97] ${
        on ? 'bg-brand-600 text-on-solid' : 'bg-white ring-1 ring-slate-200 ring-inset hover:ring-slate-400'
      }`}
    >
      {children}
    </button>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <Heading>{title}</Heading>
      {hint && <p className="text-sm text-slate-500">{hint}</p>}
    </div>
  );
}
