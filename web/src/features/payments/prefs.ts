import { deleteField, onSnapshot, writeBatch } from 'firebase/firestore';
import {
  NO_PAYMENTS, payToIn, readPaymentPrefs, type Member, type PaymentMethod, type PaymentPrefs, type PayTo, type UserDoc,
} from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useLive, type Source } from '../../hooks/live.js';
import { useUpiIds } from '../../hooks/useUpiIds.js';
import { db } from '../../lib/firebase.js';
import { paymentPrefsDoc, userDoc } from '../../lib/paths.js';

export interface MyPayments extends PaymentPrefs {
  loading: boolean;
  /** Their UPI ID from before payment methods is still on the profile, and shown as the only method. */
  legacy: boolean;
}

const LOADING: MyPayments = { ...NO_PAYMENTS, loading: true, legacy: false };

/** A UPI ID saved before there were payment methods, as one. */
const fromUpiId = (upiId: string): PaymentPrefs => ({
  methods: [{ id: 'upi', kind: 'upi', name: 'UPI', details: upiId }],
  defaultId: 'upi',
  groups: {},
});

const paymentsSource = (uid: string): Source<MyPayments> => ({
  key: `payments/${uid}`,
  initial: LOADING,
  start: (emit) => {
    let saved: PaymentPrefs | null | undefined;
    let upiId: string | null | undefined;
    const tell = () => {
      if (saved === undefined || upiId === undefined) return;
      emit({ ...(saved ?? (upiId ? fromUpiId(upiId) : NO_PAYMENTS)), loading: false, legacy: upiId !== null });
    };
    const failed = () => emit(LOADING, true);
    const stops = [
      onSnapshot(paymentPrefsDoc(uid), (snap) => {
        saved = snap.exists() ? readPaymentPrefs(snap.data()) : null;
        tell();
      }, failed),
      onSnapshot(userDoc(uid), (snap) => {
        upiId = (snap.data() as UserDoc | undefined)?.upiId ?? null;
        tell();
      }, failed),
    ];
    return () => stops.forEach((stop) => stop());
  },
});

/** Every way you can be paid. Only you can read this. */
export function useMyPayments(): MyPayments {
  const { user } = useAuth();
  return useLive(user ? paymentsSource(user.uid) : null, LOADING);
}

/**
 * The first save also takes the old UPI ID off the profile, which anyone
 * signed in may read. The onPaymentsWrite function then updates your groups.
 */
function save(uid: string, mine: MyPayments, change: { methods?: PaymentMethod[]; defaultId?: string | null; groups?: object }): Promise<void> {
  const batch = writeBatch(db);
  batch.set(paymentPrefsDoc(uid), { methods: mine.methods, defaultId: mine.defaultId, ...change }, { merge: true });
  if (mine.legacy) batch.update(userDoc(uid), { upiId: null });
  return batch.commit();
}

/** Adds it, or replaces the one with the same id. The first one is the default. */
export function saveMethod(uid: string, mine: MyPayments, method: PaymentMethod): Promise<void> {
  const known = mine.methods.some((m) => m.id === method.id);
  const methods = known ? mine.methods.map((m) => (m.id === method.id ? method : m)) : [...mine.methods, method];
  return save(uid, mine, { methods, defaultId: mine.defaultId ?? method.id });
}

export function removeMethod(uid: string, mine: MyPayments, id: string): Promise<void> {
  const methods = mine.methods.filter((m) => m.id !== id);
  return save(uid, mine, { methods, defaultId: mine.defaultId === id ? (methods[0]?.id ?? null) : mine.defaultId });
}

export const setDefaultMethod = (uid: string, mine: MyPayments, id: string) => save(uid, mine, { defaultId: id });

/** `choice` is a method's id or PAY_TO_NOTHING; null goes back to the default. */
export const setGroupMethod = (uid: string, mine: MyPayments, groupId: string, choice: string | null) =>
  save(uid, mine, { groups: { [groupId]: choice ?? deleteField() } });

/**
 * How each member wants to be paid here, by member id; null when they have
 * nothing to show, absent while that is not known yet.
 */
export function usePayTo(members: { id: string; uid: Member['uid']; payTo?: PayTo | null }[], groupId: string, currency: string): Record<string, PayTo | null> {
  // Slots from before payment methods: the UPI ID may still be on the profile.
  const old = members.filter((m) => m.uid !== null && m.payTo === undefined).map((m) => m.uid!);
  const upiIds = useUpiIds(currency === 'INR' ? old : []);
  const found: Record<string, PayTo | null> = {};
  for (const { id, uid, payTo } of members) {
    if (uid === null) found[id] = null;
    else if (payTo !== undefined) found[id] = payTo;
    else if (currency !== 'INR') found[id] = null;
    else if (uid in upiIds) found[id] = upiIds[uid] ? payToIn(fromUpiId(upiIds[uid]), groupId, currency) : null;
  }
  return found;
}
