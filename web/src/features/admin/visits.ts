import { httpsCallable } from 'firebase/functions';
import { functions } from '../../lib/firebase.js';
import { readLocal, writeLocal } from '../../lib/storage.js';
import { countryOfTimeZone } from '../../lib/timeZones.js';
import { useAuthStore } from '../../stores/auth.js';

const recordVisit = httpsCallable<{ country: string | null }, unknown>(functions, 'recordVisit');

/** Once a day on each device. Missing one only makes the count a little low, so failures are left alone. */
function visit(): void {
  const uid = useAuthStore.getState().user?.uid;
  if (!uid || document.visibilityState !== 'visible' || !navigator.onLine) return;
  const key = `visited:${uid}`;
  const today = new Date().toDateString();
  const before = readLocal(key);
  if (before === today) return;
  writeLocal(key, today);
  const country = countryOfTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '');
  recordVisit({ country }).catch(() => writeLocal(key, before ?? ''));
}

/** On sign-in, and on coming back to an app left open overnight. */
export function countVisits(): void {
  visit();
  useAuthStore.subscribe((state, prev) => {
    if (state.user?.uid !== prev.user?.uid) visit();
  });
  document.addEventListener('visibilitychange', visit);
}
