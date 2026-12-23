import { useAuthStore } from '../../stores/auth.js';
import { router } from '../../routes/index.js';
import { isSeenAt } from './seen.js';

/**
 * A tapped notification, sent here by the service worker (sw.ts). Moving there
 * inside the running app keeps everything already loaded; the worker opens the
 * page afresh only if this does not answer.
 */
function onMessage(event: MessageEvent): void {
  const data = event.data as { type?: string; url?: string } | null;
  if (data?.type !== 'OPEN' || typeof data.url !== 'string') return;
  // Still starting, or stuck at it: no answer, so the worker starts it over.
  if (useAuthStore.getState().loading) return;
  event.ports[0]?.postMessage('ok');
  void router.navigate(data.url);
}

/** Takes notifications about what is now on screen out of the phone's list. */
async function clearSeen(): Promise<void> {
  if (document.visibilityState !== 'visible' || !useAuthStore.getState().user) return;
  const registration = await navigator.serviceWorker.getRegistration();
  for (const shown of (await registration?.getNotifications?.()) ?? []) {
    const url = (shown.data as { url?: string } | null)?.url;
    if (url && isSeenAt(url, window.location.pathname)) shown.close();
  }
}

export function listenForNotifications(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', onMessage);
  const clear = () => void clearSeen().catch(() => undefined);
  let last = '';
  router.subscribe(({ location, navigation }) => {
    if (navigation.state !== 'idle' || location.pathname === last) return;
    last = location.pathname;
    clear();
  });
  document.addEventListener('visibilitychange', clear);
  // The first page: once it is known who is signed in.
  useAuthStore.subscribe((now, before) => {
    if (now.user && !before.user) clear();
  });
}
