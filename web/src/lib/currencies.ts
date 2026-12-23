import { useEffect, useState } from 'react';
import { cityAt, currencyOfCountry, DEFAULT_CURRENCY, moneyIn } from '@app/shared';
import { loadCities } from '../features/stats/cities.js';
import { countryOfTimeZone } from './timeZones.js';

const names = new Intl.DisplayNames(['en'], { type: 'currency' });
export const currencyName = (code: string): string => names.of(code) ?? code;

/** "EUR €", or just "CHF" where the sign is the code itself. */
export const currencyLabel = (code: string): string => {
  const { symbol } = moneyIn(code);
  return symbol === code ? code : `${code} ${symbol}`;
};

/**
 * The currency used where this device seems to be, from what every browser
 * tells: its time zone, then the region of its languages. Rupees otherwise.
 * The time zone goes first because plenty of phones outside the US are set to
 * "English (United States)".
 */
export function guessCurrency(
  zone: string | undefined = Intl.DateTimeFormat().resolvedOptions().timeZone,
  languages: readonly string[] = navigator.languages,
): string {
  const here = currencyOfCountry(countryOfTimeZone(zone ?? ''));
  if (here) return here;
  for (const language of languages) {
    const spoken = currencyOfCountry(regionOf(language));
    if (spoken) return spoken;
  }
  return DEFAULT_CURRENCY;
}

function regionOf(language: string): string | null {
  try {
    return new Intl.Locale(language).region ?? null;
  } catch {
    return null;
  }
}

/** From the actual position, but only where location is already allowed: this never asks. */
async function currencyAtPosition(): Promise<string | null> {
  const permission = await navigator.permissions.query({ name: 'geolocation' });
  if (permission.state !== 'granted') return null;
  const [cities, { coords }] = await Promise.all([
    loadCities(),
    new Promise<GeolocationPosition>((resolve, reject) =>
      // An old, rough fix is plenty for telling countries apart.
      navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 6 * 60 * 60 * 1000, timeout: 10_000 }),
    ),
  ]);
  return currencyOfCountry(cityAt({ lat: coords.latitude, lng: coords.longitude }, cities)?.country);
}

/** The local currency: a guess straight away, put right by the position when that may be read. */
export function useLocalCurrency(): string {
  const [currency, setCurrency] = useState(() => guessCurrency());
  useEffect(() => {
    let live = true;
    currencyAtPosition().then(
      (found) => live && found && setCurrency(found),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return currency;
}
