import { useEffect, useState } from 'react';
import { getDoc } from 'firebase/firestore';
import { adminDoc } from '../../lib/paths.js';

/** The last answer, so coming back to the home page neither asks again nor makes the link flicker. */
let known: { uid: string; admin: boolean } | null = null;

/** Only decides whether the link shows. The server checks for itself before giving any numbers. */
export function useIsAdmin(uid: string | undefined): boolean {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!uid || known?.uid === uid) return;
    let live = true;
    getDoc(adminDoc(uid)).then(
      (snap) => {
        known = { uid, admin: snap.exists() };
        if (live) refresh((n) => n + 1);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [uid]);
  return known !== null && known.uid === uid && known.admin;
}
