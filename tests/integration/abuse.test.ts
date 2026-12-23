/** The daily count and the block list, end to end: real triggers and callables in the emulator. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';

const PROJECT_ID = 'demo-expense-splitter';
const run = Date.now();
let app: App;
let db: Firestore;

beforeAll(() => {
  process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
  app = initializeApp({ projectId: PROJECT_ID }, `abuse-it-${run}`);
  db = getFirestore(app);
});

afterAll(() => deleteApp(app));

const day = () => new Date().toISOString().slice(0, 10);
const counted = (uid: string) => db.collection('_writes').doc(`${uid}_${day()}`);
const blocked = (uid: string) => db.collection('blocked').doc(uid);

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + 12_000;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() >= deadline) return value;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
const countOf = (uid: string) => async () => ((await counted(uid).get()).get('count') as number | undefined) ?? 0;

async function makeGroup(uid: string) {
  const ref = db.collection('groups').doc();
  await ref.set({
    name: 'Flood', currency: 'INR', createdBy: uid, status: 'active', uids: [uid], balances: {}, pairs: {}, balancesZero: true,
    inviteToken: 'a'.repeat(24), inviteTokenExpiresAt: Timestamp.fromMillis(run + 86_400_000), createdAt: FieldValue.serverTimestamp(),
  });
  return ref;
}

describe('daily count', () => {
  it('counts groups, slots, tabs, expenses and comments for whoever made them', async () => {
    const uid = `count-${run}`;
    const group = await makeGroup(uid);
    expect(await until(countOf(uid), (n) => n === 20)).toBe(20);
    await group.collection('members').doc('m1').set({ name: 'A', uid, photoURL: null, claimedAt: null });
    await group.collection('tabs').add({ name: 'Bar', createdBy: uid, status: 'open' });
    const expense = await group.collection('expenses').add({
      type: 'expense', description: 'Tea', date: '2026-08-01', amountPaise: 100, paidBy: 'm1', createdBy: uid,
      splitType: 'equal', splits: [{ memberId: 'm1', input: 1, owedPaise: 100 }], receiptStatus: 'none', receiptPath: null,
    });
    await group.collection('comments').add({ expenseId: expense.id, uid, text: 'Hi', createdAt: FieldValue.serverTimestamp() });
    expect(await until(countOf(uid), (n) => n === 24)).toBe(24);
    expect((await blocked(uid).get()).exists).toBe(false);
  });

  it('blocks for a day past the limit, and leaves a longer block alone', async () => {
    const [flooder, banned] = [`flood-${run}`, `banned-${run}`];
    const far = Timestamp.fromMillis(run + 365 * 86_400_000);
    await blocked(banned).set({ until: far });
    for (const uid of [flooder, banned]) {
      await counted(uid).set({ count: 1999 });
      await makeGroup(uid);
    }
    const block = await until(() => blocked(flooder).get(), (snap) => snap.exists);
    expect(block.get('until').toMillis()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    await until(countOf(banned), (n) => n > 2000);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await blocked(banned).get()).get('until').toMillis()).toBe(far.toMillis());
  });
});

describe('callables', () => {
  it('refuse a blocked caller, and an id that is really a path', async () => {
    const signUp = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `abuse-${run}@example.com`, password: 'password123', returnSecureToken: true }),
    });
    const { idToken, localId } = (await signUp.json()) as { idToken: string; localId: string };
    const status = async (name: string, data: object) => {
      const response = await fetch(`http://127.0.0.1:5001/${PROJECT_ID}/asia-south1/${name}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify({ data }),
      });
      return ((await response.json()) as { error?: { status: string } }).error?.status ?? 'OK';
    };
    expect(await status('recordVisit', {})).toBe('OK');
    expect(await status('deleteGroup', { groupId: 'g/expenses/e' })).toBe('INVALID_ARGUMENT');
    await blocked(localId).set({ until: Timestamp.fromMillis(Date.now() + 60_000) });
    expect(await status('recordVisit', {})).toBe('RESOURCE_EXHAUSTED');
  });
});
