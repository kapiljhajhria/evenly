import { useEffect, useState } from 'react';
import { parseCities, type City } from '@app/shared';

let loaded: Promise<City[]> | null = null;

/** About 450KB, so only once there is a place to name. Null until then, and when it can't be fetched. */
export function useCities(wanted: boolean): City[] | null {
  const [cities, setCities] = useState<City[] | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loaded ??= fetch(new URL('./cities.txt', import.meta.url)).then(async (response) => {
      if (!response.ok) throw new Error(`cities: ${response.status}`);
      return parseCities(await response.text());
    });
    loaded.then(
      (list) => live && setCities(list),
      () => (loaded = null),
    );
    return () => {
      live = false;
    };
  }, [wanted]);
  return cities;
}
