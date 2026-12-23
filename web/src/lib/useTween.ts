import { useEffect, useState } from 'react';

const DURATION_MS = 1100;
/** The page is still sliding in; run once it can be seen. */
const WAIT_MS = 300;
/** The last figure shown under each key, so a page you return to carries on from it. */
const shownLast = new Map<string, number>();

/**
 * A paise amount that runs to its new value instead of jumping. It starts from
 * the last value this screen showed, so after adding an expense your balance
 * moves from the old one to the new. Null: not known yet, nothing to run.
 */
export function useTween(key: string, target: number | null): number {
  const [shown, setShown] = useState(() => shownLast.get(key) ?? target ?? 0);

  useEffect(() => {
    if (target === null) return;
    const from = shownLast.get(key) ?? target;
    const show = (value: number) => {
      shownLast.set(key, value);
      setShown(value);
    };
    if (from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(target);
      return;
    }
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, Math.max(0, now - start - WAIT_MS) / DURATION_MS);
      const eased = 1 - (1 - t) ** 3;
      // In steps of 100 on the way (whole rupees or euros): flickering paise are only noise.
      show(t === 1 ? target : Math.round((from + (target - from) * eased) / 100) * 100);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key, target]);

  return shown;
}
