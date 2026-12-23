import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { citiesVisited, cityAt, parseCities } from './cities.js';
import type { Place } from './places.js';

// The real list: the rule is only as good as its answers on it.
const cities = parseCities(readFileSync(new URL('../../web/src/features/stats/cities.txt', import.meta.url), 'utf8'));

describe('cityAt', () => {
  it.each([
    ['MG Road', 12.9757, 77.606, 'Bengaluru'],
    ['Koregaon Park', 18.536, 73.894, 'Pune'],
    ['Bandra', 19.06, 72.836, 'Mumbai'],
    ['Thane, not Mumbai', 19.2, 72.97, 'Thane'],
    ['Connaught Place', 28.632, 77.22, 'Delhi'],
    ['Cyber Hub', 28.495, 77.089, 'Gurugram'],
    ['Manali, the hill station', 32.243, 77.189, 'Manali'],
    ['Baga beach', 15.556, 73.752, 'Calangute'],
    ['Lonavala', 18.75, 73.407, 'Lonavala'],
    ['Paris', 48.8584, 2.2945, 'Paris'],
  ])('%s', (_, lat, lng, name) => expect(cityAt({ lat, lng }, cities)?.name).toBe(name));

  it('names nothing out at sea', () => expect(cityAt({ lat: 10, lng: 65 }, cities)).toBeNull());
});

it('citiesVisited counts a town once, however many places are in it', () => {
  const place = (lat: number, lng: number, paise: number): Place => ({
    key: `${lat}`, lat, lng, name: null, topDescription: '', paise, count: 1, firstDate: '2026-01-01', lastDate: '2026-01-01',
  });
  const visits = citiesVisited([place(12.97, 77.6, 100), place(12.93, 77.62, 200), place(18.53, 73.87, 50), place(10, 65, 9)], cities);
  expect(visits.map((v) => [v.name, v.paise, v.placeKeys.length])).toEqual([['Bengaluru', 300, 2], ['Pune', 50, 1]]);
});
