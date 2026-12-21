import { useEffect, useState } from 'react';
import type { LocationCapture } from './useLocation.js';

/** Long enough to read and reach Undo; the location field still shows it afterwards. */
const SHOW_FOR_MS = 10_000;
/** Beyond this a fix is a neighbourhood, not a place: say so. */
const ROUGH_METRES = 200;

const distance = (metres: number) => (metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${metres} m`);

/**
 * Auto location fills the place in silently, which is wrong whenever the
 * expense happened somewhere else — added at home after the trip, or by a
 * friend who wasn't there. So say it out loud, with how sure the fix is, and
 * offer Undo right there. Shown once per form; the accuracy updates live as
 * the fix improves.
 */
export function AutoLocationNotice({ capture }: { capture: LocationCapture }) {
  const { auto, location, watching, clear } = capture;
  const showing = auto && location !== null;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!showing || dismissed) return;
    const timer = setTimeout(() => setDismissed(true), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [showing, dismissed]);

  if (!showing || dismissed) return null;
  const accuracy = location.accuracy;
  return (
    <div
      role="status"
      className="chrome-dark pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-slate-900 py-2 pr-2 pl-4 text-sm text-white shadow-lg"
    >
      <p className="min-w-0 flex-1 text-pretty">
        Using where you are now{location.name ? ` (${location.name})` : ''} as this expense’s place
        {accuracy !== null && (
          <span className="tabular text-slate-300">
            {' '}
            — accurate to about {distance(accuracy)}
            {accuracy > ROUGH_METRES ? ', so only roughly' : ''}
            {watching ? ', still improving' : ''}
          </span>
        )}
        .
      </p>
      <button
        type="button"
        onClick={() => {
          clear();
          setDismissed(true);
        }}
        className="min-h-11 shrink-0 rounded-xl px-3 font-semibold text-accent-300 hover:bg-white/10"
      >
        Undo
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Keep this location and close"
        className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
