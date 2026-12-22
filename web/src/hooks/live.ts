import { useCallback, useSyncExternalStore } from 'react';
import { useAuthStore } from '../stores/auth.js';

/**
 * Live data that outlives the page showing it. A page used to open its own
 * listeners and start from nothing, so every tap flashed a spinner and the
 * layout jumped twice. Here a listener is shared by everything that wants the
 * same data and is kept a little while after the last page lets go, so moving
 * between pages finds it already filled, and re-reads nothing.
 */
export interface Source<T> {
  key: string;
  /** What to show until the first answer. Must be the same object every time. */
  initial: T;
  /** Start listening. `failed` marks the listener as dead: it is not reused. */
  start: (emit: (value: T, failed?: boolean) => void) => () => void;
}

interface Entry {
  value: unknown;
  answered: boolean;
  failed: boolean;
  watchers: Set<() => void>;
  stop: () => void;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const LINGER_MS = 60_000;
const entries = new Map<string, Entry>();

function drop(key: string, entry: Entry): void {
  clearTimeout(entry.timer);
  if (entries.get(key) === entry) entries.delete(key);
  entry.stop();
}

export function watch<T>(source: Source<T>, onChange: () => void): () => void {
  let entry = entries.get(source.key);
  if (!entry) {
    const fresh: Entry = {
      value: source.initial,
      answered: false,
      failed: false,
      watchers: new Set(),
      stop: () => {},
      timer: undefined,
    };
    entry = fresh;
    entries.set(source.key, fresh);
    fresh.stop = source.start((value, failed = false) => {
      fresh.value = value;
      fresh.answered = true;
      fresh.failed = failed;
      for (const watcher of [...fresh.watchers]) watcher();
    });
  }
  const held = entry;
  // Each caller gets its own handle, so the same function may watch twice.
  const watcher = () => onChange();
  clearTimeout(held.timer);
  held.watchers.add(watcher);
  return () => {
    held.watchers.delete(watcher);
    if (held.watchers.size > 0) return;
    if (held.failed) drop(source.key, held);
    else held.timer = setTimeout(() => drop(source.key, held), LINGER_MS);
  };
}

export const peek = <T>(source: Source<T>): T => (entries.get(source.key)?.value as T | undefined) ?? source.initial;

/** `off` is what to return while there is nothing to listen to; keep it constant. */
export function useLive<T>(source: Source<T> | null, off: T): T {
  const key = source?.key;
  const subscribe = useCallback(
    (onChange: () => void) => (source ? watch(source, onChange) : () => {}),
    // The key says everything about a source; the object itself is new each render.
    [key],
  );
  return useSyncExternalStore(subscribe, () => (source ? peek(source) : off));
}

/**
 * Before a page opens: start its data and give it a moment to arrive, so the
 * page slides in already filled. Never holds a tap up for longer than `maxMs`.
 */
export function warm(sources: readonly Source<any>[], maxMs = 280): Promise<void> {
  const waits = sources.map(
    (source) =>
      new Promise<void>((resolve) => {
        const answered = () => entries.get(source.key)?.answered ?? true;
        const release = watch(source, () => {
          if (answered()) done();
        });
        const timer = setTimeout(() => done(), maxMs);
        let finished = false;
        function done() {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          // Let the page take over before this lets go.
          setTimeout(release, 1000);
          resolve();
        }
        if (answered()) done();
      }),
  );
  return Promise.all(waits).then(() => undefined);
}

/** Nothing one person loaded may be there for the next one to sign in. */
export function dropAll(): void {
  for (const [key, entry] of [...entries]) drop(key, entry);
}

useAuthStore.subscribe((state, previous) => {
  if (previous.user && previous.user.uid !== state.user?.uid) dropAll();
});
