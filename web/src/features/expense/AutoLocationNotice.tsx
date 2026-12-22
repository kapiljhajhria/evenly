import { useEffect, useRef, useState } from 'react';
import type { ExpenseLocation } from '@app/shared';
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
 *
 * It unfolds at the top of the form, under the page's bar, and stays there on
 * scrolling: the amount field opens the keyboard at once, which covers
 * anything at the bottom of a phone.
 */
export function AutoLocationNotice({ capture }: { capture: LocationCapture }) {
  const { auto, location, watching, clear } = capture;
  const showing = auto && location !== null;
  const [dismissed, setDismissed] = useState(false);
  const open = showing && !dismissed;

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setDismissed(true), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // Undo takes the place away at once; the words stay while it folds up.
  const last = useRef<ExpenseLocation | null>(null);
  useEffect(() => {
    if (showing) last.current = location;
  }, [showing, location]);
  const place = showing ? location : last.current;
  const accuracy = place?.accuracy ?? null;

  return (
    <div
      role="status"
      inert={!open}
      className={`sticky top-[calc(3.5rem+0.5rem)] z-10 grid max-w-xl transition-[grid-template-rows,margin,opacity] duration-300 ease-(--ease) ${
        open ? 'grid-rows-[1fr]' : 'mb-0! grid-rows-[0fr] opacity-0'
      }`}
    >
      <div className="min-h-0 overflow-hidden rounded-xl">
        {place && (
          <div className="chrome-dark flex items-center gap-1 bg-slate-900 py-2 pr-1 pl-4 text-sm text-white">
            <p className="min-w-0 flex-1 text-pretty">
              Using where you are now{place.name ? ` (${place.name})` : ''} as this expense’s place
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
              // Keep the field focused, so the keyboard does not drop and shift the page.
              onPointerDown={(event) => event.preventDefault()}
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
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => setDismissed(true)}
              aria-label="Keep this location and close"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
