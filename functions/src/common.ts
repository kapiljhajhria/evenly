import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError } from 'firebase-functions/v2/https';

if (getApps().length === 0) initializeApp();

/** India-centric app: keep functions next to the Firestore/Storage location. */
export const REGION = 'asia-south1';

setGlobalOptions({ region: REGION, maxInstances: 10 });

export const db = getFirestore();
export const bucket = (): ReturnType<ReturnType<typeof getStorage>['bucket']> => getStorage().bucket();

/** Ids come from callers: a slash would reach some other document, posing as a group. */
export const groupRef = (groupId: string) => {
  if (groupId.includes('/')) throw new HttpsError('invalid-argument', 'That is not a group.');
  return db.collection('groups').doc(groupId);
};
export const membersRef = (groupId: string) => groupRef(groupId).collection('members');
export const expensesRef = (groupId: string) => groupRef(groupId).collection('expenses');
export const tabsRef = (groupId: string) => groupRef(groupId).collection('tabs');

export const receiptFolder = (groupId: string): string => `receipts/${groupId}/`;
