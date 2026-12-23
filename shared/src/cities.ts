/**
 * Which town a spend was in, from a list shipped with the app: no lookup
 * service ever hears where anyone has been. The list is made by
 * web/scripts/generate-cities.py from GeoNames.
 */
import { distanceMetres, type Place } from './places.js';

export interface City {
  name: string;
  /** ISO 3166 two-letter code. */
  country: string;
  lat: number;
  lng: number;
  /** Thousands of people. */
  population: number;
}

export interface CityVisit {
  key: string;
  name: string;
  country: string;
  paise: number;
  /** Spends there. */
  count: number;
  /** Keys of the separate places there. */
  placeKeys: string[];
}

/** Further from every town than this and it is named after none. */
export const MAX_CITY_METRES = 40_000;
/** From this many thousand people a city covers its suburbs. */
const BIG_CITY = 500;

/** How far a big city reaches: 20km for Mumbai, 7 for Gurugram. */
const reachMetres = (city: City): number => Math.min(20_000, 240 * Math.sqrt(city.population));

export function parseCities(text: string): City[] {
  const cities: City[] = [];
  for (const line of text.split('\n')) {
    const [name, country, lat, lng, population] = line.split('\t');
    if (!name || !country || population === undefined) continue;
    cities.push({ name, country, lat: Number(lat), lng: Number(lng), population: Number(population) });
  }
  return cities;
}

/**
 * The big city whose reach the point is deepest inside, else the nearest
 * town. Nearest alone would name central Delhi after its cantonment.
 */
export function cityAt(point: { lat: number; lng: number }, cities: readonly City[]): City | null {
  let within: City | null = null;
  let depth = 1;
  let nearest: City | null = null;
  let distance = MAX_CITY_METRES;
  for (const city of cities) {
    // Cheap first: a degree of latitude is 111km everywhere.
    if (Math.abs(city.lat - point.lat) > 0.4) continue;
    const metres = distanceMetres(city, point);
    if (metres > MAX_CITY_METRES) continue;
    if (city.population >= BIG_CITY && metres / reachMetres(city) <= depth) {
      depth = metres / reachMetres(city);
      within = city;
    }
    if (metres <= distance) {
      distance = metres;
      nearest = city;
    }
  }
  return within ?? nearest;
}

/** The towns the places are in, most spent first. */
export function citiesVisited(places: readonly Place[], cities: readonly City[]): CityVisit[] {
  const visits = new Map<string, CityVisit>();
  for (const place of places) {
    const city = cityAt(place, cities);
    if (!city) continue;
    const key = `${city.name}|${city.country}|${city.lat}|${city.lng}`;
    const visit = visits.get(key) ?? { key, name: city.name, country: city.country, paise: 0, count: 0, placeKeys: [] };
    visit.paise += place.paise;
    visit.count += place.count;
    visit.placeKeys.push(place.key);
    visits.set(key, visit);
  }
  return [...visits.values()].sort((a, b) => b.paise - a.paise || a.name.localeCompare(b.name));
}
