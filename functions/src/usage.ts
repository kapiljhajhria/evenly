import { createHash } from 'node:crypto';
import { Timestamp, type Query } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { UsageStats, Visits } from '@app/shared';
import { addVisit, summarizeVisits, USAGE_WEEKS, VISIT_DAYS } from '@app/shared';
import { db } from './common.js';
import { guardCall } from './abuse.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Kept under a hash of the uid, so the records do not show whose they are.
 * No rule matches this collection: only these functions can read or write it.
 */
const visitsRef = (uid: string) => db.collection('visits').doc(createHash('sha256').update(uid).digest('hex'));

/** The app says it was opened, once a day per device: the day and the country, nothing else. */
export const recordVisit = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await guardCall(request.auth.uid);
  const { country } = (request.data ?? {}) as { country?: unknown };
  const place = typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null;
  const ref = visitsRef(request.auth.uid);
  await db.runTransaction(async (tx) => {
    const next = addVisit(((await tx.get(ref)).data() as Visits | undefined) ?? null, place, Date.now());
    if (next) tx.set(ref, { ...next, lastAt: Timestamp.now() });
  });
  return {};
});

const count = async (query: Query): Promise<number> => (await query.count().get()).data().count;

/**
 * Totals for the admin page. Who is an admin is a document in `admins`, which
 * only the Firebase console can create, checked here on the server: the page
 * itself holds nothing worth getting at.
 */
export const usageStats = onCall(async (request): Promise<UsageStats> => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await guardCall(request.auth.uid);
  if (!(await db.collection('admins').doc(request.auth.uid).get()).exists) {
    throw new HttpsError('permission-denied', 'Only Evenly’s admin can see this.');
  }

  const now = Date.now();
  const at = (daysAgo: number) => Timestamp.fromMillis(now - daysAgo * DAY_MS);
  const users = db.collection('users');
  const groups = db.collection('groups');
  const entries = db.collectionGroup('expenses');
  const expenses = entries.where('type', '==', 'expense');
  const last30 = (query: Query) => count(query.where('createdAt', '>=', at(30)));
  const week = async (ago: number) => {
    const during = (query: Query) =>
      count(query.where('createdAt', '>=', at((ago + 1) * 7)).where('createdAt', '<', at(ago * 7)));
    const [u, g, e] = await Promise.all([during(users), during(groups), during(entries)]);
    return { startMs: now - (ago + 1) * 7 * DAY_MS, users: u, groups: g, entries: e };
  };

  const [userTotal, userNew, active, closed, deleted, groupNew, expenseTotal, expenseNew, paymentTotal, visits, weeks] =
    await Promise.all([
      count(users),
      last30(users),
      count(groups.where('status', '==', 'active')),
      count(groups.where('status', '==', 'closed')),
      count(groups.where('status', '==', 'deleted')),
      last30(groups),
      count(expenses),
      last30(expenses),
      count(entries.where('type', '==', 'settlement')),
      db.collection('visits').where('lastAt', '>=', at(VISIT_DAYS)).select('country', 'days').get(),
      Promise.all(Array.from({ length: USAGE_WEEKS }, (_, i) => week(USAGE_WEEKS - 1 - i))),
    ]);

  return {
    atMs: now,
    users: { total: userTotal, last30: userNew },
    groups: { active, closed, deleted, last30: groupNew },
    expenses: { total: expenseTotal, last30: expenseNew },
    payments: { total: paymentTotal },
    visits: summarizeVisits(visits.docs.map((d) => d.data() as Visits), now),
    weeks,
  };
});
