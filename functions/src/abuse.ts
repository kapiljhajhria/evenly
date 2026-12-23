import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { CallLimiter } from '@app/shared';
import { db } from './common.js';

/**
 * Guards against one signed-in person flooding the app.
 *
 * - Things written straight to Firestore are counted per person per day by the
 *   create triggers (countCreated). Past the limit they land in `blocked/{uid}`
 *   and firestore.rules refuses their writes for a day. The count runs just
 *   behind the writes, so a fast script overshoots a little before it stops.
 * - Calls are limited per person per minute (guardCall), in memory: a limit
 *   kept in Firestore would cost a write for every call it refuses. Each
 *   instance counts on its own, so the real ceiling is maxInstances times it.
 *
 * To block someone by hand, make `blocked/{uid}` in the console with a
 * timestamp field `until`.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Far above real use: settling one long tab writes up to 240 expenses. */
export const DAILY_CREATES = 2000;
/** What a new group counts for: at most 100 a day. */
export const GROUP_WEIGHT = 20;

const blockedRef = (uid: string) => db.collection('blocked').doc(uid);

async function isBlocked(uid: string): Promise<boolean> {
  const until = (await blockedRef(uid).get()).get('until') as Timestamp | undefined;
  return until !== undefined && until.toMillis() > Date.now();
}

/** Never throws: counting must not fail the trigger that maintains balances. */
export async function countCreated(uid: string | undefined, weight = 1): Promise<void> {
  if (!uid) return;
  try {
    const now = Date.now();
    const ref = db.collection('_writes').doc(`${uid}_${new Date(now).toISOString().slice(0, 10)}`);
    await ref.set({ count: FieldValue.increment(weight), expiresAt: Timestamp.fromMillis(now + 2 * DAY_MS) }, { merge: true });
    if (((await ref.get()).get('count') as number) <= DAILY_CREATES) return;
    // Already blocked, perhaps by hand and for longer: leave it.
    if (await isBlocked(uid)) return;
    await blockedRef(uid).set({ until: Timestamp.fromMillis(now + DAY_MS), reason: 'daily limit' });
    logger.error('blocked for a day: created too much', { uid });
  } catch (error) {
    logger.warn('counting writes failed', { uid, error });
  }
}

const limiter = new CallLimiter();

/** Refuses a caller who is blocked or calling too often. Every callable starts with this. */
export async function guardCall(uid: string, perMinute = 60): Promise<void> {
  // The integration tests make a day's worth of calls in seconds.
  if (process.env['FUNCTIONS_EMULATOR'] !== 'true' && !limiter.allow(uid, perMinute, Date.now())) {
    throw new HttpsError('resource-exhausted', 'That is a lot at once. Wait a minute and try again.');
  }
  if (await isBlocked(uid)) {
    throw new HttpsError('resource-exhausted', 'Too much was added from your account. Try again tomorrow.');
  }
}
