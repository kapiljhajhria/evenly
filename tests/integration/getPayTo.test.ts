/** Who may see how someone is paid: the getPayTo callable, over the emulators. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';

const PROJECT_ID = 'demo-expense-splitter';
const AUTH_HOST = '127.0.0.1:9099';
const FUNCTIONS_HOST = '127.0.0.1:5001';
const REGION = 'asia-south1';

let app: App;
let db: Firestore;

interface EmulatorUser {
  uid: string;
  idToken: string;
}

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

interface CallResult {
  ok: boolean;
  result?: Record<string, unknown>;
  status?: string;
  message?: string;
}

async function callFunction(name: string, user: EmulatorUser, data: unknown): Promise<CallResult> {
  const response = await fetch(`http://${FUNCTIONS_HOST}/${PROJECT_ID}/${REGION}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.idToken}` },
    body: JSON.stringify({ data }),
  });
  const body = (await response.json()) as {
    result?: Record<string, unknown>;
    error?: { status?: string; message?: string };
  };
  return response.ok
    ? { ok: true, result: body.result }
    : { ok: false, status: body.error?.status, message: body.error?.message };
}

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
  app = initializeApp({ projectId: PROJECT_ID }, `pay-it-${Date.now()}`);
  db = getFirestore(app);
});

afterAll(async () => {
  await deleteApp(app);
});

let groupId: string;
let asha: EmulatorUser;
let bo: EmulatorUser;
let chitra: EmulatorUser;

const groupRef = () => db.collection('groups').doc(groupId);
const member = (id: string) => groupRef().collection('members').doc(id);
const ask = (user: EmulatorUser, memberId: string) => callFunction('getPayTo', user, { groupId, memberId });

beforeAll(async () => {
  [asha, bo, chitra] = await Promise.all(['asha', 'bo', 'chitra'].map((name) => signUp(`${name}-${Date.now()}@example.com`))) as [EmulatorUser, EmulatorUser, EmulatorUser];
  await db.doc(`users/${asha.uid}/settings/payments`).set({
    methods: [{ id: 'u', kind: 'upi', name: 'UPI', details: 'asha@oksbi' }], defaultId: 'u',
  });
});

/** Bo owes Asha, Chitra owes Bo; two of the three have ticked. */
beforeEach(async () => {
  const ref = db.collection('groups').doc();
  groupId = ref.id;
  const now = Timestamp.now();
  await ref.set({
    name: 'Goa', currency: 'INR', createdBy: asha.uid, status: 'active', uids: [asha.uid, bo.uid, chitra.uid],
    balances: { a: 500, b: -200, c: -300 }, pairs: { 'a|b': -500, 'b|c': -300 }, balancesZero: false, createdAt: now,
  });
  const slots = { a: asha.uid, b: bo.uid, c: chitra.uid, d: null };
  await Promise.all(Object.entries(slots).map(([id, uid]) =>
    member(id).set({ name: id, uid, photoURL: null, claimedAt: null, createdAt: now, allInAt: id === 'a' || id === 'b' ? now : null })));
});

describe('getPayTo', () => {
  it('shows someone who owes how to pay', async () => {
    const call = await ask(bo, 'a');
    expect(call.ok, call.message).toBe(true);
    expect(call.result).toEqual({ payTo: { kind: 'upi', name: 'UPI', details: 'asha@oksbi' } });
  });

  it('says so when they have nothing to show', async () => {
    expect((await ask(chitra, 'b')).result).toEqual({ payTo: null });
  });

  it('still finds a UPI ID saved on the profile long ago', async () => {
    await db.doc(`users/${bo.uid}`).set({ displayName: 'Bo', photoURL: null, upiId: 'bo@ybl' });
    expect((await ask(chitra, 'b')).result).toMatchObject({ payTo: { details: 'bo@ybl' } });
    await db.doc(`users/${bo.uid}`).delete();
  });

  it('refuses a member who does not owe them, and the one who is owed', async () => {
    expect((await ask(chitra, 'a')).status).toBe('PERMISSION_DENIED');
    expect((await ask(asha, 'b')).status).toBe('PERMISSION_DENIED');
  });

  it('follows the fewest-payments plan when that is on', async () => {
    await groupRef().update({ simplifyDebts: true });
    expect((await ask(chitra, 'a')).result).toMatchObject({ payTo: { details: 'asha@oksbi' } });
    expect((await ask(chitra, 'b')).status).toBe('PERMISSION_DENIED');
  });

  it('waits until half the joined members have ticked', async () => {
    await member('b').update({ allInAt: null });
    expect((await ask(bo, 'a')).status).toBe('FAILED_PRECONDITION');
  });

  it('works out the debts of a group from before they were stored', async () => {
    const { pairs: _pairs, ...old } = (await groupRef().get()).data()!;
    await groupRef().set(old);
    expect((await ask(bo, 'a')).status).toBe('PERMISSION_DENIED');
    await groupRef().collection('expenses').add({
      type: 'expense', description: 'Taxi', amountPaise: 200, paidBy: 'a', createdBy: asha.uid,
      splits: [{ memberId: 'b', input: 1, owedPaise: 200 }], date: '2026-12-01', createdAt: Timestamp.now(),
    });
    expect((await ask(bo, 'a')).ok).toBe(true);
  });

  it('refuses outsiders and closed groups', async () => {
    const outsider = await signUp(`out-${Date.now()}@example.com`);
    expect((await ask(outsider, 'a')).status).toBe('PERMISSION_DENIED');
    await groupRef().update({ status: 'closed' });
    expect((await ask(bo, 'a')).status).toBe('FAILED_PRECONDITION');
  });
});
