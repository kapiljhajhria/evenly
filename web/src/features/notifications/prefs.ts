import { arrayRemove, arrayUnion, onSnapshot, setDoc } from 'firebase/firestore';
import type { NotificationKind, NotificationPrefs, QuietHours } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useLive, type Source } from '../../hooks/live.js';
import { notificationPrefsDoc } from '../../lib/paths.js';

const NONE: NotificationPrefs = {};

const prefsSource = (uid: string): Source<NotificationPrefs> => ({
  key: `notificationPrefs/${uid}`,
  initial: NONE,
  start: (emit) =>
    onSnapshot(
      notificationPrefsDoc(uid),
      (snap) => emit((snap.data() as NotificationPrefs | undefined) ?? NONE),
      () => emit(NONE, true),
    ),
});

/** What you are told about, on all your devices. The functions read the same document. */
export function useNotificationPrefs(): NotificationPrefs {
  const { user } = useAuth();
  return useLive(user ? prefsSource(user.uid) : null, NONE);
}

const save = (uid: string, change: object) => setDoc(notificationPrefsDoc(uid), change, { merge: true });

export const setKind = (uid: string, kind: NotificationKind, on: boolean) => save(uid, { [kind]: on });
export const setMuted = (uid: string, groupId: string, muted: boolean) =>
  save(uid, { mutedGroups: muted ? arrayUnion(groupId) : arrayRemove(groupId) });
/** The clock they are set by is this device's, wherever it is now. */
export const setQuiet = (uid: string, hours: Pick<QuietHours, 'from' | 'to'> | null) =>
  save(uid, { quiet: hours && { ...hours, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
