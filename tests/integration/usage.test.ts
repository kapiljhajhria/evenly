/**
 * The admin's usage totals over the Functions emulator. What matters most is
 * who is refused, and that nothing in the answer or the records names anyone.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { usageDay, type UsageStats } from '@app/shared';

const PROJECT_ID = 'demo-expense-splitter';
const AUTH_HOST = '127.0.0.1:9099';
const FUNCTIONS_HOST = '127.0.0.1:5001';
const REGION = 'asia-south1';

let app: App;
let db: Firestore;

interface EmulatorUser { uid: string; idToken: string }

async function signUp(email: string): Promise<EmulatorUser> {
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123', returnSecureToken: true }),
    },
  );
  const body = (await response.json()) as { idToken: string; localId: string };
  if (!response.ok) throw new Error(`signUp failed: ${JSON.stringify(body)}`);
  return { uid: body.localId, idToken: body.idToken };
}

async function callFunction(name: string, user: EmulatorUser | null, data: unknown) {
  const response = await fetch(`http://${FUNCTIONS_HOST}/${PROJECT_ID}/${REGION}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(user && { Authorization: `Bearer ${user.idToken}` }) },
    body: JSON.stringify({ data }),
  });
  const body = (await response.json()) as {
    result?: Record<string, unknown>;
    error?: { status?: string; message?: string };
  };
  return response.ok
    ? { ok: true as const, result: body.result }
    : { ok: false as const, status: body.error?.status, message: body.error?.message };
}

let admin: EmulatorUser;
let other: EmulatorUser;
const stats = async () => {
  const response = await callFunction('usageStats', admin, {});
  expect(response.ok).toBe(true);
  return (response as { result: unknown }).result as UsageStats;
};

beforeAll(async () => {
  process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
  app = initializeApp({ projectId: PROJECT_ID }, `usage-it-${Date.now()}`);
  db = getFirestore(app);
  admin = await signUp(`usage-admin-${Date.now()}@example.com`);
  other = await signUp(`usage-other-${Date.now()}@example.com`);
  await db.collection('admins').doc(admin.uid).set({});
});

afterAll(async () => {
  await deleteApp(app);
});

describe('usageStats', () => {
  it('refuses everyone but an admin, even with a flag on their own profile', async () => {
    await db.collection('users').doc(other.uid).set({ displayName: 'Other', photoURL: null, isAdmin: true, createdAt: Timestamp.now() });
    expect(await callFunction('usageStats', other, {})).toMatchObject({ ok: false, status: 'PERMISSION_DENIED' });
    expect(await callFunction('usageStats', null, {})).toMatchObject({ ok: false, status: 'UNAUTHENTICATED' });
  });

  it('counts people, groups, expenses and payments', async () => {
    const before = await stats();
    const group = db.collection('groups').doc();
    await group.set({
      name: 'Secret trip', currency: 'INR', status: 'active', createdBy: other.uid, createdAt: Timestamp.now(),
      uids: [other.uid], balances: {}, balancesZero: true, defaultSplit: null,
    });
    for (const id of ['m', 'n']) await group.collection('members').doc(id).set({ name: 'Secret', uid: id === 'm' ? other.uid : null, photoURL: null });
    const old = Timestamp.fromMillis(Date.now() - 40 * 24 * 60 * 60 * 1000);
    const entry = (type: string, createdAt: Timestamp) =>
      group.collection('expenses').add({
        type, createdAt, updatedAt: createdAt, createdBy: other.uid, description: 'Secret', date: '2026-08-01', amountPaise: 100,
        paidBy: 'm', splitType: 'equal', splits: [{ memberId: type === 'expense' ? 'm' : 'n', input: 1, owedPaise: 100 }],
        receiptStatus: 'none', receiptPath: null,
      });
    await entry('expense', Timestamp.now());
    await entry('expense', old);
    await entry('settlement', Timestamp.now());
    await db.collection('users').doc(`old-${Date.now()}`).set({ displayName: 'Old', photoURL: null, createdAt: old });

    const after = await stats();
    expect(after.users.total - before.users.total).toBe(1);
    expect(after.users.last30 - before.users.last30).toBe(0);
    expect(after.groups.active - before.groups.active).toBe(1);
    expect(after.expenses.total - before.expenses.total).toBe(2);
    expect(after.expenses.last30 - before.expenses.last30).toBe(1);
    expect(after.payments.total - before.payments.total).toBe(1);
    expect(after.weeks).toHaveLength(12);
    expect(after.weeks.at(-1)!.entries - before.weeks.at(-1)!.entries).toBe(2);
    expect(JSON.stringify(after)).not.toContain('Secret');
  });
});

describe('recordVisit', () => {
  it('counts a person once a day, without saying who', async () => {
    const before = await stats();
    for (const country of ['PT', 'PT']) expect((await callFunction('recordVisit', other, { country })).ok).toBe(true);
    const after = await stats();
    expect(after.visits.today - before.visits.today).toBe(1);
    expect(after.visits.countries).toContainEqual({ country: 'PT', people: 1 });

    const records = await db.collection('visits').where('country', '==', 'PT').get();
    expect(records.size).toBe(1);
    expect(records.docs[0]!.id).not.toBe(other.uid);
    expect(records.docs[0]!.data()).toEqual({ country: 'PT', days: [usageDay(Date.now())], lastAt: expect.any(Timestamp) });
  });

  it('stores no country for anything that is not one', async () => {
    await callFunction('recordVisit', other, { country: '<script>' });
    expect((await db.collection('visits').where('country', '==', null).get()).size).toBeGreaterThan(0);
  });

  it('needs a signed-in user', async () => {
    expect(await callFunction('recordVisit', null, { country: 'PT' })).toMatchObject({ ok: false, status: 'UNAUTHENTICATED' });
  });
});
