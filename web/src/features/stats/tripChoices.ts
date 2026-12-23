import { onSnapshot, setDoc } from 'firebase/firestore';
import type { TripChoices } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useLive, type Source } from '../../hooks/live.js';
import { tripChoicesDoc } from '../../lib/paths.js';

const NONE: TripChoices = {};

const choicesSource = (uid: string): Source<TripChoices> => ({
  key: `tripChoices/${uid}`,
  initial: NONE,
  start: (emit) =>
    onSnapshot(
      tripChoicesDoc(uid),
      (snap) => emit((snap.data()?.['groups'] as TripChoices | undefined) ?? NONE),
      () => emit(NONE, true),
    ),
});

/** Which groups you said were trips, or were not. The rest are guessed (tripDays). */
export function useTripChoices(): TripChoices {
  const { user } = useAuth();
  return useLive(user ? choicesSource(user.uid) : null, NONE);
}

export const setIsTrip = (uid: string, groupId: string, isTrip: boolean) =>
  setDoc(tripChoicesDoc(uid), { groups: { [groupId]: isTrip } }, { merge: true });
