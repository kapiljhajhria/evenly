/**
 * Where the money was spent, for the insights map. Expenses with a location
 * are grouped into places (spends within a short walk of each other) and into
 * days. Pure, like computeInsights, and in the same scope: a member's view
 * counts their share, a category filter narrows it, and payments and deleted
 * expenses never count.
 */
import { categoryInfo } from './category.js';
import { isDeleted, isValidLocation, locationName } from './expense.js';
import type { InsightExpense, InsightScope } from './insights.js';
import type { ExpenseLocation } from './types.js';

export interface PlaceExpense extends InsightExpense {
  description?: string;
  location?: unknown;
  /** `HH:mm`, when recorded; orders the journey within a day. */
  time?: string | null;
}

export interface PlacePoint {
  lat: number;
  lng: number;
  paise: number;
  date: string;
  time?: string | null;
  /** A hotel or other stay: where the day ended, whatever time the bill was recorded. */
  stay?: boolean;
  description: string;
}

export interface Place {
  /** Stable for a given set of expenses; for React keys and selection. */
  key: string;
  /** Centre of the spends in it, weighted by count. */
  lat: number;
  lng: number;
  /** The name most often given to a spend here, if anyone named one. */
  name: string | null;
  /** The description of the largest spend here, as a fallback label. */
  topDescription: string;
  paise: number;
  count: number;
  firstDate: string;
  lastDate: string;
}

export interface PlaceDay {
  /** `YYYY-MM-DD`. */
  date: string;
  paise: number;
  /** Located spends that day, for fitting the map to it. */
  points: PlacePoint[];
}

export interface Places {
  /** Spends in scope. */
  count: number;
  /** Of those, how many have a location. */
  located: number;
  /** Their total. */
  locatedPaise: number;
  /** Largest first. */
  places: Place[];
  /** Oldest first; only days with a located spend. */
  days: PlaceDay[];
}

/** Spends closer than this count as one place — the same café, one market. */
export const PLACE_RADIUS_METRES = 150;

/** Fewer than this and a map says nothing a list wouldn't. */
export const MIN_LOCATED_FOR_MAP = 3;
/** Share of spends that need a location before the map is a fair picture. */
export const MIN_LOCATED_SHARE = 0.5;
/** ...unless there are this many — plenty for a long-running group. */
export const ENOUGH_LOCATED_FOR_MAP = 20;

const EARTH_RADIUS_METRES = 6_371_000;

export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether enough spends have a location for the map to be worth showing. */
export function mapIsUseful(places: Pick<Places, 'count' | 'located'>): boolean {
  if (places.located < MIN_LOCATED_FOR_MAP) return false;
  return places.located >= ENOUGH_LOCATED_FOR_MAP || places.located >= places.count * MIN_LOCATED_SHARE;
}

/** How many more spends need a location before mapIsUseful() turns true. */
export function locationsNeeded(places: Pick<Places, 'count' | 'located'>): number {
  if (mapIsUseful(places)) return 0;
  const forShare = Math.ceil(places.count * MIN_LOCATED_SHARE);
  const target = Math.max(MIN_LOCATED_FOR_MAP, Math.min(forShare, ENOUGH_LOCATED_FOR_MAP));
  return Math.max(0, target - places.located);
}

interface Cluster {
  lat: number;
  lng: number;
  names: Map<string, number>;
  top: PlacePoint;
  paise: number;
  count: number;
  firstDate: string;
  lastDate: string;
}

export function computePlaces(expenses: readonly PlaceExpense[], scope: InsightScope = {}): Places {
  const memberId = scope.memberId ?? null;
  const categoryFilter = scope.category ?? null;

  let count = 0;
  const points: (PlacePoint & { name: string | null })[] = [];

  for (const expense of expenses) {
    if (expense.type !== 'expense' || isDeleted(expense)) continue;
    if (categoryFilter !== null && categoryInfo(expense.category).key !== categoryFilter) continue;
    const amount =
      memberId === null
        ? expense.amountPaise
        : expense.splits.reduce((sum, split) => (split.memberId === memberId ? sum + split.owedPaise : sum), 0);
    if (amount <= 0) continue;
    count += 1;
    if (!isValidLocation(expense.location)) continue;
    points.push({
      lat: expense.location.lat,
      lng: expense.location.lng,
      paise: amount,
      date: expense.date,
      time: typeof expense.time === 'string' ? expense.time : null,
      stay: categoryInfo(expense.category).key === 'stay',
      description: typeof expense.description === 'string' ? expense.description : '',
      name: locationName(expense.location),
    });
  }

  // Greedy, largest spend first, so each place is anchored on its biggest
  // bill rather than on whichever came first. Plenty fast for a group's
  // worth of expenses.
  const clusters: Cluster[] = [];
  for (const point of [...points].sort((a, b) => b.paise - a.paise || a.date.localeCompare(b.date))) {
    const home = clusters.find((c) => distanceMetres(c, point) <= PLACE_RADIUS_METRES);
    if (!home) {
      clusters.push({
        lat: point.lat,
        lng: point.lng,
        names: new Map(point.name ? [[point.name, 1]] : []),
        top: point,
        paise: point.paise,
        count: 1,
        firstDate: point.date,
        lastDate: point.date,
      });
      continue;
    }
    home.lat = (home.lat * home.count + point.lat) / (home.count + 1);
    home.lng = (home.lng * home.count + point.lng) / (home.count + 1);
    if (point.name) home.names.set(point.name, (home.names.get(point.name) ?? 0) + 1);
    home.paise += point.paise;
    home.count += 1;
    if (point.date < home.firstDate) home.firstDate = point.date;
    if (point.date > home.lastDate) home.lastDate = point.date;
  }

  const places = clusters
    .map((c): Place => {
      const name = [...c.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
      return {
        key: `${c.top.lat},${c.top.lng}`,
        lat: Number(c.lat.toFixed(6)),
        lng: Number(c.lng.toFixed(6)),
        name,
        topDescription: c.top.description,
        paise: c.paise,
        count: c.count,
        firstDate: c.firstDate,
        lastDate: c.lastDate,
      };
    })
    .sort((a, b) => b.paise - a.paise || a.key.localeCompare(b.key));

  const byDay = new Map<string, PlaceDay>();
  for (const { name: _name, ...point } of points) {
    const day = byDay.get(point.date) ?? { date: point.date, paise: 0, points: [] };
    day.paise += point.paise;
    day.points.push(point);
    byDay.set(point.date, day);
  }

  return {
    count,
    located: points.length,
    locatedPaise: points.reduce((sum, p) => sum + p.paise, 0),
    places,
    days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export interface JourneyStop {
  lat: number;
  lng: number;
  firstDate: string;
  lastDate: string;
  /** What was spent, at mapped places, in the spends merged into this stop. */
  paise: number;
  /** How many spends it merges. */
  count: number;
  /** The biggest spend here, as a label. */
  label: string;
}

/** A spend closer than this to the previous stop is the same stop — the next café in town, not a move. */
export const JOURNEY_MERGE_METRES = 2_000;

/**
 * Date, then time; spends without a time sort after that day's timed ones.
 * A stay sorts last of all: a hotel bill is recorded whenever — at booking,
 * at check-in, at lunch the same day — but the night was spent there, so
 * that is where the day's line ends.
 */
function byWhen(a: PlacePoint, b: PlacePoint): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (Boolean(a.stay) !== Boolean(b.stay)) return a.stay ? 1 : -1;
  const ta = a.time ?? '99:99';
  const tb = b.time ?? '99:99';
  return ta.localeCompare(tb) || b.paise - a.paise;
}

/**
 * The trip as a line: every located spend in the order it happened, with a
 * spend within JOURNEY_MERGE_METRES of the previous stop folded into it. So a
 * day's cafés in one town are one stop, while a fuel stop on the highway, a
 * detour up the coast or a move to the next town each get their own. The
 * line only moves when the group did — and it moves every time they did,
 * not just once a day.
 *
 * Order is the expense's date and time, with a stay pinned to the end of its
 * day (see byWhen). Any other wrong time shows as a detour; fixing the time
 * fixes the line.
 */
export function journeyStops(days: readonly PlaceDay[]): JourneyStop[] {
  const points = days.flatMap((day) => day.points).sort(byWhen);
  const stops: (JourneyStop & { top: number })[] = [];
  for (const point of points) {
    const last = stops[stops.length - 1];
    if (last && distanceMetres(last, point) <= JOURNEY_MERGE_METRES) {
      last.lastDate = point.date;
      last.paise += point.paise;
      last.count += 1;
      if (point.paise > last.top) {
        last.top = point.paise;
        last.label = point.description;
      }
      continue;
    }
    stops.push({
      lat: point.lat,
      lng: point.lng,
      firstDate: point.date,
      lastDate: point.date,
      paise: point.paise,
      count: 1,
      label: point.description,
      top: point.paise,
    });
  }
  return stops.map(({ top: _top, ...stop }) => stop);
}

export interface RecentPlace {
  lat: number;
  lng: number;
  name: string | null;
  uses: number;
  lastDate: string;
}

/**
 * Places used before, to pick from again: most used first, then most recent.
 * Pins within PLACE_RADIUS_METRES are one place, kept at its latest pin and
 * named after its latest named use.
 */
export function recentPlaces(
  expenses: readonly { location?: unknown; date: string; deletedAt?: unknown }[],
  limit = 6,
): RecentPlace[] {
  const places: RecentPlace[] = [];
  const newestFirst = [...expenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const expense of newestFirst) {
    if (isDeleted(expense) || !isValidLocation(expense.location)) continue;
    const name = locationName(expense.location);
    const same = places.find((p) => distanceMetres(p, expense.location as ExpenseLocation) <= PLACE_RADIUS_METRES);
    if (same) {
      same.uses += 1;
      same.name ??= name;
    } else {
      places.push({ lat: expense.location.lat, lng: expense.location.lng, name, uses: 1, lastDate: expense.date });
    }
  }
  return places
    .sort((a, b) => b.uses - a.uses || (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0))
    .slice(0, limit);
}
