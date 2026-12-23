/**
 * Recovering from a stale build.
 *
 * The on-demand chunks (PDF export, the map) are not precached, so after a
 * deploy an app still running the previous build asks the server for files
 * that no longer exist. Hosting answers with index.html, and the browser
 * reports "Expected a JavaScript module… MIME type of text/html" or
 * "Failed to fetch dynamically imported module". The only fix is to move
 * this window onto the new build: tell the waiting service worker to take
 * over, then reload.
 */

const ATTEMPTED_KEY = 'evenly.staleReload';

export class StaleAppError extends Error {
  constructor() {
    super('Evenly was updated since this page was opened.');
    this.name = 'StaleAppError';
  }
}

const STALE_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /Expected a JavaScript.*module script/i,
  /MIME type of "text\/html"/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
];

export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return STALE_PATTERNS.some((pattern) => pattern.test(message));
}

/** Wrap a lazy `import()` so a stale build fails as StaleAppError instead of a MIME-type riddle. */
export async function lazy<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (isStaleChunkError(error)) throw new StaleAppError();
    throw error;
  }
}

/** Time to finish downloading a build on a slow phone. After this, reload anyway. */
const UPDATE_WAIT_MS = 10_000;

/**
 * Puts the new service worker in charge. Watches the worker itself rather than
 * `controllerchange`, which never fires in a tab no worker controls: one that
 * was hard-refreshed.
 */
async function activateNewWorker(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return;
  if (!registration.waiting && !registration.installing) await registration.update();
  const worker = registration.waiting ?? registration.installing;
  if (!worker) return;
  await new Promise<void>((resolve) => {
    const step = () => {
      if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
      else if (worker.state === 'activated' || worker.state === 'redundant') resolve();
    };
    worker.addEventListener('statechange', step);
    step();
  });
}

/** Move this window onto the new build. Always ends in a reload, whatever the worker does. */
export async function applyUpdateAndReload(): Promise<void> {
  await Promise.race([
    activateNewWorker().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, UPDATE_WAIT_MS)),
  ]);
  window.location.reload();
}

/**
 * Once per session: update and reload, telling the caller so it can say
 * why the page is about to go. A second failure in the same session means
 * the reload did not land on the new build (the old worker still holds
 * this window), so say what to do by hand instead of looping.
 */
export async function recoverFromStaleApp(): Promise<string> {
  let attempted = false;
  try {
    attempted = sessionStorage.getItem(ATTEMPTED_KEY) === '1';
    sessionStorage.setItem(ATTEMPTED_KEY, '1');
  } catch {
    // No sessionStorage: try once anyway.
  }
  if (attempted) {
    return (
      'Evenly was updated since this page was opened, and this window is still on the old version. ' +
      'Close every Evenly tab or window — on a phone, fully close the app — open it again, then try the download.'
    );
  }
  setTimeout(() => void applyUpdateAndReload(), 800);
  return 'Evenly was updated since this page was opened. Loading the new version now — then try the download again.';
}
