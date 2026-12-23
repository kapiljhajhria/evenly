import type { Timestamp } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { groupCurrency, payToIn, readPaymentPrefs, type Group } from '@app/shared';
import { db, groupRef } from './common.js';

export const paymentsRef = (uid: string) => db.collection('users').doc(uid).collection('settings').doc('payments');

/**
 * Someone changed how they are paid: put the method that now applies on their
 * member document in every group. It reads the settings again inside the
 * transaction, so two quick changes cannot finish in the wrong order, and is
 * retried on failure, since old details would send money to the wrong place.
 */
export const onPaymentsWrite = onDocumentWritten(
  { document: 'users/{uid}/settings/payments', retry: true },
  async (event) => {
    const { uid } = event.params;
    await db.runTransaction(async (tx) => {
      const prefs = readPaymentPrefs((await tx.get(paymentsRef(uid))).data());
      const slots = (await tx.get(db.collectionGroup('members').where('uid', '==', uid))).docs;
      if (slots.length === 0) return;
      const groupIds = slots.map((slot) => slot.ref.parent.parent!.id);
      const groups = await tx.getAll(...groupIds.map(groupRef));
      slots.forEach((slot, i) => {
        const group = groups[i]!.data() as Group<Timestamp> | undefined;
        if (!group) return;
        const payTo = payToIn(prefs, groupIds[i]!, groupCurrency(group));
        const now = slot.get('payTo');
        if (now !== undefined && JSON.stringify(fields(now)) === JSON.stringify(fields(payTo))) return;
        tx.update(slot.ref, { payTo });
      });
    });
  },
);

/** Firestore gives a map's keys back in its own order. */
const fields = (payTo: { kind: string; name: string; details: string } | null) => payTo && [payTo.kind, payTo.name, payTo.details];
