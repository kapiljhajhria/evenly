import { useEffect, useState } from 'react';
import { parseCities, type City } from '@app/shared';

let loaded: Promise<City[]> | null = null;

/** About 450KB, so only when there is a place to name. Tried again after a failure. */
export function loadCities(): Promise<City[]> {
  loaded ??= fetch(new URL('./cities.txt', import.meta.url))
    .then(async (response) => {
      if (!response.ok) throw new Error(`cities: ${response.status}`);
      return parseCities(await response.text());
    })
    .catch((error: Error) => {
      loaded = null;
      throw error;
    });
  return loaded;
}

/** Null until there is a place to name, and when the list can't be fetched. */
export function useCities(wanted: boolean): City[] | null {
  const [cities, setCities] = useState<City[] | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadCities().then((list) => live && setCities(list), () => undefined);
    return () => {
      live = false;
    };
  }, [wanted]);
  return cities;
}
