import { useEffect, useState } from 'react';
import { getDoc } from 'firebase/firestore';
import { adminDoc } from '../../lib/paths.js';

/** Only decides whether the link shows. The server checks for itself before giving any numbers. */
export function useIsAdmin(uid: string | undefined): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    setAdmin(false);
    if (!uid) return;
    let live = true;
    getDoc(adminDoc(uid)).then(
      (snap) => live && setAdmin(snap.exists()),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [uid]);
  return admin;
}
