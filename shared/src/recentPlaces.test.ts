import { describe, expect, it } from 'vitest';
import { recentPlaces } from './places.js';

const at = (lat: number, lng: number, date: string, name: string | null = null, extra = {}) => ({
  date,
  location: { lat, lng, accuracy: 10, name },
  ...extra,
});

describe('recentPlaces', () => {
  it('merges nearby pins, puts the most used first, and keeps a name', () => {
    const places = recentPlaces([
      at(15.5, 73.8, '2026-12-01', 'Dorm cafe'),
      at(15.5003, 73.8002, '2026-12-03'), // ~40 m away: same place
      at(15.5001, 73.8, '2026-12-02'),
      at(15.6, 73.9, '2026-12-04', 'Beach shack'),
    ]);
    expect(places.map((p) => [p.name, p.uses])).toEqual([
      ['Dorm cafe', 3],
      ['Beach shack', 1],
    ]);
    expect(places[0]!.lastDate).toBe('2026-12-03');
  });

  it('breaks ties by the latest use and skips deleted or unlocated expenses', () => {
    const places = recentPlaces([
      at(10, 70, '2026-11-01', 'Old'),
      at(11, 71, '2026-11-05', 'New'),
      at(12, 72, '2026-11-09', 'Deleted', { deletedAt: { toMillis: () => 1 } }),
      { date: '2026-11-10', location: null },
    ]);
    expect(places.map((p) => p.name)).toEqual(['New', 'Old']);
  });
});
