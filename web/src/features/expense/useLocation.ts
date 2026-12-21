import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExpenseLocation } from '@app/shared';

export type LocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'unavailable';

export interface LocationCapture {
  location: ExpenseLocation | null;
  status: LocationStatus;
  error: string | null;
  capture: () => void;
  /** Auto mode: keep the most precise fix while the form is open. */
  watch: () => void;
  /** True while `watch` is still looking for a better fix. */
  watching: boolean;
  /**
   * The location was picked by auto location, not by the person: worth
   * telling them, since where they are now may not be where they spent
   * (an expense added at home after the trip). False once they choose.
   */
  auto: boolean;
  /** A location entered by hand. */
  set: (location: ExpenseLocation) => void;
  rename: (name: string) => void;
  clear: () => void;
}

const OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  // Better to give up than to hang the form on a cold GPS fix.
  timeout: 12_000,
  maximumAge: 60_000,
};

/** Precise enough to stop watching: the right building. */
const GOOD_ENOUGH_METRES = 20;
const WATCH_FOR_MS = 120_000;

function toLocation(position: GeolocationPosition): ExpenseLocation {
  return {
    lat: Number(position.coords.latitude.toFixed(6)),
    lng: Number(position.coords.longitude.toFixed(6)),
    accuracy: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null,
    name: null,
  };
}

function describe(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location permission was denied. You can allow it in your browser settings.';
    case error.POSITION_UNAVAILABLE:
      return 'Could not get a location fix. Try again outdoors or on mobile data.';
    case error.TIMEOUT:
      return 'Locating took too long. Try again.';
    default:
      return 'Could not get your location.';
  }
}

/**
 * Location capture. Nothing is requested until `capture()` or `watch()` is
 * called; `watch()` runs only when the person left auto location on.
 */
export function useLocationCapture(initial: ExpenseLocation | null = null): LocationCapture {
  const [location, setLocation] = useState<ExpenseLocation | null>(initial);
  const [status, setStatus] = useState<LocationStatus>(initial ? 'ready' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [auto, setAuto] = useState(false);
  const watchRef = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  const stopWatch = useCallback(() => {
    if (!watchRef.current) return;
    navigator.geolocation.clearWatch(watchRef.current.id);
    clearTimeout(watchRef.current.timer);
    watchRef.current = null;
    setWatching(false);
    // Gave up without a single fix: back to the buttons.
    setStatus((current) => (current === 'locating' ? 'idle' : current));
  }, []);
  useEffect(() => stopWatch, [stopWatch]);

  const failed = useCallback((positionError: GeolocationPositionError) => {
    setStatus(positionError.code === positionError.PERMISSION_DENIED ? 'denied' : 'unavailable');
    setError(describe(positionError));
  }, []);

  const capture = useCallback(() => {
    stopWatch();
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      setError('This browser cannot share a location.');
      return;
    }
    // Geolocation needs a secure context. Browsers report this as a plain
    // permission denial, which reads as "you said no" when the real cause is
    // the URL — exactly what happens testing the dev server from a phone over
    // http://192.168.x.x. localhost counts as secure; a LAN IP does not.
    if (!window.isSecureContext) {
      setStatus('unavailable');
      setError('Location needs a secure connection. Open the app over HTTPS or on localhost.');
      return;
    }
    setStatus('locating');
    setError(null);
    setAuto(false);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation(toLocation(position));
        setStatus('ready');
      },
      failed,
      OPTIONS,
    );
  }, [stopWatch, failed]);

  const watch = useCallback(() => {
    if (watchRef.current || !('geolocation' in navigator) || !window.isSecureContext) return;
    setStatus('locating');
    setWatching(true);
    const id = navigator.geolocation.watchPosition(
      (position) => {
        const next = toLocation(position);
        // Only a more precise fix replaces the current one; a typed name stays.
        setLocation((current) =>
          current?.accuracy != null && next.accuracy !== null && next.accuracy >= current.accuracy
            ? current
            : { ...next, name: current?.name ?? null },
        );
        setAuto(true);
        setStatus('ready');
        if (next.accuracy !== null && next.accuracy <= GOOD_ENOUGH_METRES) stopWatch();
      },
      (positionError) => {
        // GPS drops out between fixes indoors; only a refusal is final.
        if (positionError.code !== positionError.PERMISSION_DENIED) return;
        stopWatch();
        failed(positionError);
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    watchRef.current = { id, timer: setTimeout(stopWatch, WATCH_FOR_MS) };
  }, [stopWatch, failed]);

  const set = useCallback((next: ExpenseLocation) => {
    stopWatch();
    setLocation(next);
    setAuto(false);
    setStatus('ready');
    setError(null);
  }, [stopWatch]);

  const rename = useCallback((name: string) => {
    setLocation((current) => (current ? { ...current, name: name || null } : current));
  }, []);

  const clear = useCallback(() => {
    stopWatch();
    setLocation(null);
    setAuto(false);
    setStatus('idle');
    setError(null);
  }, [stopWatch]);

  return { location, status, error, capture, watch, watching, auto, set, rename, clear };
}
