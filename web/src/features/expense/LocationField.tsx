import { useEffect, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { FirebaseError } from 'firebase/app';
import type { ExpenseLocation, ParsedLocation, RecentPlace } from '@app/shared';
import {
  appleMapsUrl,
  distanceMetres,
  PLACE_RADIUS_METRES,
  formatCoords,
  geoUri,
  locationName,
  mapsUrl,
  MAX_LOCATION_NAME_LENGTH,
  parseLocationInput,
} from '@app/shared';
import { Button, Input, Spinner } from '../../components/ui.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useLazy } from '../../lib/useLazy.js';
import { isAndroid, isInAppWebview, isIos } from '../../lib/webview.js';
import { resolveMapLink } from './api.js';
import type { LocationCapture } from './useLocation.js';

const PARSE_ERRORS: Record<Exclude<ParsedLocation, { ok: true }>['reason'], string> = {
  'short-link': 'That share link needs a connection to open. Try again when you’re online, or pick the spot on the map.',
  unrecognised: 'Couldn’t find coordinates in that. Try 12.9716, 77.5946 or a full Google Maps link.',
};

/** Some shared places open to a search, not a pin, so even the full link has no coordinates. */
const NO_COORDS_BEHIND_LINK =
  'That link opens a place by name, without coordinates. Pick the spot on the map instead, or copy the coordinates from the pin.';

/** Where the picker opens with nothing better to go on: the last spot picked, else India. */
const LAST_PIN_KEY = 'evenly:lastPin';
const INDIA = { lat: 22.5, lng: 79, zoom: 4 };

function lastPin(): { lat: number; lng: number; zoom: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_PIN_KEY) ?? 'null') as { lat?: unknown; lng?: unknown } | null;
    if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      return { lat: saved.lat, lng: saved.lng, zoom: 13 };
    }
  } catch {
    // Private mode or a corrupt value: fall through.
  }
  return INDIA;
}

/** Categories that are usually paid for somewhere other than where they happen. */
const BOOKED_FROM_ELSEWHERE = new Set(['stay']);

/**
 * Optional, opt-in: nothing is requested until a button is pressed.
 *
 * `category` is the expense's category key. For a stay, "use current
 * location" is nearly always wrong — the hotel was booked from the lunch
 * table or the sofa — so the map comes first and a GPS fix gets a warning.
 */
export function LocationField({
  capture: control,
  category = null,
  recent = [],
}: {
  capture: LocationCapture;
  category?: string | null;
  /** Places used before in this group, most used first. */
  recent?: readonly RecentPlace[];
}) {
  const { location, status, error, capture, set, rename, clear, watching } = control;
  const [mode, setMode] = useState<'buttons' | 'paste' | 'pick'>('buttons');
  const booked = category !== null && BOOKED_FROM_ELSEWHERE.has(category);

  if (mode === 'pick') {
    const start = location ? { lat: location.lat, lng: location.lng, zoom: 16 } : lastPin();
    return (
      <PinPicker
        start={start}
        onUse={(at) => {
          // Moving the pin keeps the name; GPS accuracy no longer applies.
          set({ lat: at.lat, lng: at.lng, accuracy: null, name: location?.name ?? null });
          setMode('buttons');
        }}
        onCancel={() => setMode('buttons')}
      />
    );
  }

  const chips = <RecentChips recent={recent} current={location} onPick={set} />;

  if (location) {
    return (
      <div className="space-y-2">
      <div className="rounded-xl bg-white px-3 pt-1 pb-0.5 ring-1 ring-slate-200 ring-inset">
        <div className="flex items-center gap-2">
          <PinIcon />
          <input
            value={location.name ?? ''}
            onChange={(e) => rename(e.target.value)}
            maxLength={MAX_LOCATION_NAME_LENGTH}
            placeholder="Name this place (optional)"
            aria-label="Place name"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base font-semibold outline-none placeholder:font-normal placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={() => {
              clear();
              setMode('buttons');
            }}
            className="min-h-11 pl-2 text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-red-600"
          >
            Remove
          </button>
        </div>
        <p className="tabular text-sm text-slate-500">
          {formatCoords(location)}
          {location.accuracy !== null ? ` · ±${location.accuracy}m` : ' · entered by hand'}
          {watching && ' · getting more precise…'}
        </p>
        {booked && location.accuracy !== null && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-pretty text-amber-900">
            This is where you are now. If the hotel is somewhere else, use <span className="font-medium">Adjust on map</span>{' '}
            to put the pin on the hotel.
          </p>
        )}
        <span className="flex flex-wrap items-center gap-x-4 text-sm">
          <button type="button" onClick={() => setMode('pick')} className="min-h-11 font-semibold underline underline-offset-4">
            Adjust on map
          </button>
          <MapLinks location={location} />
        </span>
      </div>
      {chips}
      </div>
    );
  }

  if (mode === 'paste') {
    return <ManualEntry onUse={set} onCancel={() => setMode('buttons')} onPick={() => setMode('pick')} />;
  }

  const here = (
    <Button key="here" type="button" variant="secondary" onClick={capture} busy={status === 'locating'}>
      {status === 'locating' ? 'Getting location…' : 'Use current location'}
    </Button>
  );
  const pick = (
    <Button key="pick" type="button" variant="secondary" onClick={() => setMode('pick')}>
      {booked ? 'Pick the hotel on the map' : 'Pick on map'}
    </Button>
  );
  const paste = (
    <Button key="paste" type="button" variant="secondary" onClick={() => setMode('paste')}>
      Paste link or coordinates
    </Button>
  );
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">{booked ? [pick, paste, here] : [here, pick, paste]}</div>
      {error && <p className="text-sm text-amber-700">{error}</p>}
      {!error && booked && (
        <p className="text-sm text-pretty text-slate-500">
          Optional. Use the hotel's location, not where you booked it from — a stay is where the day ends on the route.
        </p>
      )}
      {!error && !booked && <p className="text-sm text-slate-500">Optional. Only asked for when you tap it.</p>}
      {chips}
    </div>
  );
}

/** One tap to reuse a place, for when you go back to the same café. */
function RecentChips({
  recent,
  current,
  onPick,
}: {
  recent: readonly RecentPlace[];
  current: ExpenseLocation | null;
  onPick: (location: ExpenseLocation) => void;
}) {
  if (recent.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-semibold">Recent places</p>
      <div className="flex flex-wrap gap-1.5">
        {recent.map((place) => {
          const here = current !== null && distanceMetres(place, current) <= PLACE_RADIUS_METRES;
          return (
            <button
              key={`${place.lat},${place.lng}`}
              type="button"
              aria-pressed={here}
              onClick={() => onPick({ lat: place.lat, lng: place.lng, accuracy: null, name: place.name })}
              className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-btn bg-white px-3.5 text-base ring-1 ring-slate-200 ring-inset hover:ring-slate-400 aria-pressed:bg-brand-600 aria-pressed:font-bold aria-pressed:text-on-solid"
            >
              <span className="truncate">{place.name ?? formatCoords({ ...place, accuracy: null, name: null })}</span>
              {place.uses > 1 && <span className="text-sm opacity-70">×{place.uses}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ManualEntry({
  onUse,
  onCancel,
  onPick,
}: {
  onUse: (location: ExpenseLocation) => void;
  onCancel: () => void;
  onPick: () => void;
}) {
  const online = useOnline();
  const [text, setText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const use = (parsed: Extract<ParsedLocation, { ok: true }>) =>
    onUse({ lat: parsed.lat, lng: parsed.lng, accuracy: null, name: parsed.name });

  /** Short links can't be read in the browser; the server follows them. */
  const resolve = async (input: string) => {
    const link = /https?:\/\/\S+/i.exec(input)?.[0];
    if (!link || !online) {
      setParseError(PARSE_ERRORS['short-link']);
      return;
    }
    setResolving(true);
    setParseError(null);
    try {
      const { data } = await resolveMapLink({ url: link });
      const parsed = parseLocationInput(data.url);
      if (parsed.ok) use(parsed);
      else setParseError(NO_COORDS_BEHIND_LINK);
    } catch (error) {
      setParseError(
        error instanceof FirebaseError && error.code === 'functions/invalid-argument'
          ? error.message
          : 'Couldn’t open that link right now. Try again, or pick the spot on the map.',
      );
    } finally {
      setResolving(false);
    }
  };

  const apply = (input: string) => {
    const parsed = parseLocationInput(input);
    if (parsed.ok) use(parsed);
    else if (parsed.reason === 'short-link') void resolve(input);
    else setParseError(PARSE_ERRORS[parsed.reason]);
  };

  // A paste is a complete value, so take it straight away. Typed input waits
  // for "Use" — "12.97, 7" is a valid coordinate halfway through typing 77.59.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    const parsed = parseLocationInput(pasted);
    if (parsed.ok) {
      event.preventDefault();
      use(parsed);
    } else if (parsed.reason === 'short-link') {
      // Let the link land in the box so it's clear what is being opened.
      void resolve(pasted);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter would otherwise submit the whole expense form.
    if (event.key === 'Enter') {
      event.preventDefault();
      if (text.trim() && !resolving) apply(text);
    }
  };

  return (
    <div className="space-y-2">
      <Input
        autoFocus
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setParseError(null);
        }}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        disabled={resolving}
        placeholder="Google Maps link or 12.9716, 77.5946"
        aria-label="Map link or coordinates"
        inputMode="url"
        autoComplete="off"
      />
      {resolving ? (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner className="size-3.5" /> Opening the link…
        </p>
      ) : parseError ? (
        <p className="text-sm text-amber-700">
          {parseError}{' '}
          <button type="button" onClick={onPick} className="font-medium underline">
            Pick on map
          </button>
        </p>
      ) : (
        <p className="text-sm text-slate-500">Google or Apple Maps links (short ones too), geo: links and coordinates all work.</p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => apply(text)} disabled={!text.trim()} busy={resolving}>
          Use
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function PinPicker({
  start,
  onUse,
  onCancel,
}: {
  start: { lat: number; lng: number; zoom: number };
  onUse: (at: { lat: number; lng: number }) => void;
  onCancel: () => void;
}) {
  const online = useOnline();
  const { value: PinPickerMap, failed } = useLazy(() => import('./PinPickerMap.js').then((m) => m.PinPickerMap));
  const [at, setAt] = useState<{ lat: number; lng: number }>(start);

  const use = () => {
    try {
      localStorage.setItem(LAST_PIN_KEY, JSON.stringify(at));
    } catch {
      // Not remembering the spot is fine.
    }
    onUse(at);
  };

  const unavailable = !online || failed;
  return (
    <div className="space-y-2">
      {unavailable ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 ring-1 ring-slate-200">
          {online ? 'The map couldn’t load.' : 'The map needs a connection.'} You can still paste coordinates or use your current location.
        </p>
      ) : PinPickerMap ? (
        <PinPickerMap center={start} zoom={start.zoom} onMove={setAt} />
      ) : (
        <div className="flex h-72 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200 sm:h-80">
          <Spinner className="size-5" />
        </div>
      )}
      {!unavailable && <p className="tabular text-sm text-slate-500">Move the map to put the pin on the spot · {formatCoords({ ...at, accuracy: null, name: null })}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={use} disabled={unavailable || !PinPickerMap}>
          Use this spot
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type MapTarget = { label: string; href: string; external: boolean };

/**
 * Android hands a `geo:` link to whichever map app the person picks. iOS has
 * no chooser, so offer both big apps. In-app webviews often drop `geo:`
 * silently, so they get the plain https link.
 */
function mapTargets(location: ExpenseLocation): MapTarget[] {
  if (isInAppWebview()) return [{ label: 'View on map', href: mapsUrl(location), external: true }];
  if (isAndroid()) return [{ label: 'Open in maps', href: geoUri(location), external: false }];
  if (isIos()) {
    return [
      { label: 'Apple Maps', href: appleMapsUrl(location), external: true },
      { label: 'Google Maps', href: mapsUrl(location), external: true },
    ];
  }
  return [{ label: 'View on map', href: mapsUrl(location), external: true }];
}

export function MapLinks({ location, className = '' }: { location: ExpenseLocation; className?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.lat}, ${location.lng}`);
      setCopied(true);
    } catch {
      // Clipboard needs a secure context and permission; nothing useful to say.
    }
  };

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-4 ${className}`}>
      {mapTargets(location).map((target) => (
        <a
          key={target.label}
          href={target.href}
          {...(target.external ? { target: '_blank', rel: 'noreferrer' } : {})}
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-600 underline underline-offset-4"
        >
          {target.label}
          <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      ))}
      <button type="button" onClick={copy} className="min-h-11 text-slate-600 underline underline-offset-4 hover:text-slate-900">
        {copied ? 'Copied' : 'Copy coordinates'}
      </button>
    </span>
  );
}

/** Read-only location line for the expense list. */
export function LocationSummary({ location }: { location: ExpenseLocation }) {
  const name = locationName(location);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-4">
      {name && (
        <span className="inline-flex min-w-0 items-center gap-1 text-slate-600">
          <PinIcon />
          <span className="truncate">{name}</span>
        </span>
      )}
      <MapLinks location={location} />
    </span>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" strokeLinejoin="round" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
