import type { Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  allInSummary, fromUpiId, groupCurrency, NO_PAYMENTS, pairDebts, pairwiseDebts, paymentPlan, payToIn, readPaymentPrefs,
  type Expense, type Group, type Member, type PaymentPrefs, type PayTo, type UserDoc,
} from '@app/shared';
import { guardCall } from './abuse.js';
import { db, expensesRef, groupRef, membersRef } from './common.js';

async function paymentPrefsOf(uid: string): Promise<PaymentPrefs> {
  const user = db.collection('users').doc(uid);
  const [payments, profile] = await db.getAll(user.collection('settings').doc('payments'), user);
  if (payments!.exists) return readPaymentPrefs(payments!.data());
  // From before payment methods, and not saved since.
  const upiId = (profile!.data() as UserDoc | undefined)?.upiId;
  return upiId ? fromUpiId(upiId) : NO_PAYMENTS;
}

/**
 * How to pay one member. The only way anyone sees another person's payment
 * details, so it is refused unless the caller has a reason to: Settle up asks
 * them to pay that person, and enough of the group has ticked that their
 * expenses are in. Null when that person has nothing to show here.
 */
export const getPayTo = onCall(async (request): Promise<{ payTo: PayTo | null }> => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { uid } = request.auth;
  await guardCall(uid);
  const { groupId, memberId } = (request.data ?? {}) as { groupId?: unknown; memberId?: unknown };
  if (typeof groupId !== 'string' || groupId === '' || typeof memberId !== 'string' || memberId === '') {
    throw new HttpsError('invalid-argument', 'groupId and memberId are required.');
  }

  const [groupSnap, memberSnaps] = await Promise.all([groupRef(groupId).get(), membersRef(groupId).get()]);
  const group = groupSnap.data() as Group<Timestamp> | undefined;
  const members = memberSnaps.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Member<Timestamp>) }));
  const me = members.find((m) => m.uid === uid);
  if (!group || !me) throw new HttpsError('permission-denied', 'You are not in this group.');
  if (group.status !== 'active') throw new HttpsError('failed-precondition', 'This group is closed.');
  if (!allInSummary(members).ready) {
    throw new HttpsError('failed-precondition', 'Not enough people have confirmed that their expenses are in yet.');
  }

  // Groups older than `pairs` get it with their next expense.
  const debts = group.pairs
    ? pairDebts(group.pairs)
    : pairwiseDebts((await expensesRef(groupId).get()).docs.map((doc) => doc.data() as Expense<Timestamp>));
  const plan = paymentPlan({ balances: group.balances ?? {}, debts, simplify: group.simplifyDebts === true });
  if (!plan.some((t) => t.from === me.id && t.to === memberId)) {
    throw new HttpsError('permission-denied', 'You can see how to pay someone only when you owe them.');
  }

  const receiverUid = members.find((m) => m.id === memberId)?.uid;
  return { payTo: receiverUid ? payToIn(await paymentPrefsOf(receiverUid), groupId, groupCurrency(group)) : null };
});
