import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc, collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc,
  updateDoc, where, writeBatch, Timestamp,
} from 'firebase/firestore';
import {
  ALICE, BOB, CAROL, GROUP_ID, SLOT_ALICE, SLOT_BOB, SLOT_GHOST, STRANGER,
  expenseData, futureTimestamp, groupDocData, makeTestEnv, seedExpense, seedGroup,
} from './helpers.js';

let env: RulesTestEnvironment;

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

beforeAll(async () => {
  env = await makeTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedGroup(env);
});

describe('users: your own profile', () => {
  const profile = (overrides: Record<string, unknown> = {}) => ({
    displayName: 'Alice',
    photoURL: null,
    createdAt: Timestamp.now(),
    ...overrides,
  });

  it('lets you create your own profile', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE), profile()));
  });

  it('blocks writing someone else profile', async () => {
    await assertFails(setDoc(doc(as(BOB), 'users', ALICE), profile()));
  });

  it.each([
    ['an empty name', { displayName: '' }],
    ['a name past the 40 char cap', { displayName: 'x'.repeat(41) }],
    ['a non-string name', { displayName: 42 }],
    ['a null name', { displayName: null }],
  ])('rejects %s', async (_label, patch) => {
    await assertFails(setDoc(doc(as(ALICE), 'users', ALICE), profile(patch)));
  });

  it('lets you rename yourself, but not rewrite createdAt', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE), profile()));
    await assertSucceeds(updateDoc(doc(as(ALICE), 'users', ALICE), { displayName: 'Ali' }));
    await assertFails(updateDoc(doc(as(ALICE), 'users', ALICE), { createdAt: Timestamp.now() }));
  });

  it('blocks profile reads by anyone else, signed in or out', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', ALICE), profile());
    });
    await assertFails(getDoc(doc(anon(), 'users', ALICE)));
    await assertFails(getDoc(doc(as(BOB), 'users', ALICE)));
    await assertSucceeds(getDoc(doc(as(ALICE), 'users', ALICE)));
  });
});

describe('admins and visits', () => {
  it('lets nobody make themselves, or anyone, an admin', async () => {
    await assertFails(setDoc(doc(as(ALICE), 'admins', ALICE), {}));
    await assertFails(setDoc(doc(as(ALICE), 'admins', BOB), { admin: true }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'admins', ALICE), {}));
    await assertFails(updateDoc(doc(as(ALICE), 'admins', ALICE), { more: true }));
    await assertFails(deleteDoc(doc(as(ALICE), 'admins', ALICE)));
  });

  it('shows you only whether you are one', async () => {
    await assertSucceeds(getDoc(doc(as(ALICE), 'admins', ALICE)));
    await assertFails(getDoc(doc(as(ALICE), 'admins', BOB)));
    await assertFails(getDocs(collection(as(ALICE), 'admins')));
  });

  it('keeps visit records from everyone, admins included', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'admins', ALICE), {}));
    await assertFails(getDocs(collection(as(ALICE), 'visits')));
    await assertFails(setDoc(doc(as(ALICE), 'visits', ALICE), { country: 'IN', days: [] }));
  });
});

describe('groups: read', () => {
  it('lets a member read the group', async () => {
    await assertSucceeds(getDoc(doc(as(BOB), 'groups', GROUP_ID)));
  });

  it('blocks a signed-in stranger', async () => {
    await assertFails(getDoc(doc(as(STRANGER), 'groups', GROUP_ID)));
  });

  it('blocks anonymous reads', async () => {
    await assertFails(getDoc(doc(anon(), 'groups', GROUP_ID)));
  });
});

describe('groups: create', () => {
  it('allows a well-formed group owned by the caller', async () => {
    await assertSucceeds(
      setDoc(doc(as(CAROL), 'groups', 'new-1'), groupDocData({ createdBy: CAROL, uids: [CAROL] })),
    );
  });

  it('rejects seeding yourself into someone else group list', async () => {
    await assertFails(
      setDoc(doc(as(CAROL), 'groups', 'new-2'), groupDocData({ createdBy: CAROL, uids: [CAROL, ALICE] })),
    );
  });

  it('rejects createdBy spoofing', async () => {
    await assertFails(
      setDoc(doc(as(CAROL), 'groups', 'new-3'), groupDocData({ createdBy: ALICE, uids: [CAROL] })),
    );
  });

  it('rejects a group that starts with non-empty balances', async () => {
    await assertFails(
      setDoc(
        doc(as(CAROL), 'groups', 'new-4'),
        groupDocData({ createdBy: CAROL, uids: [CAROL], balances: { [SLOT_ALICE]: 5000 } }),
      ),
    );
  });

  it('takes any currency code, and nothing else', async () => {
    const create = (id: string, currency: unknown) =>
      setDoc(doc(as(CAROL), 'groups', id), groupDocData({ createdBy: CAROL, uids: [CAROL], currency }));
    await assertSucceeds(create('eur', 'EUR'));
    await assertSucceeds(create('jpy', 'JPY'));
    for (const bad of ['eur', 'EURO', 'xEURx', '€', '', 978, null]) await assertFails(create('bad', bad));
  });

  it('rejects a short invite token', async () => {
    await assertFails(
      setDoc(doc(as(CAROL), 'groups', 'new-5'), groupDocData({ createdBy: CAROL, uids: [CAROL], inviteToken: 'short' })),
    );
  });
});

describe('groups: update', () => {
  it('never lets the currency change: every amount is counted in its units', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { currency: 'EUR' }));
  });

  it('lets the creator rename the group', async () => {
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { name: 'Goa 2.0' }));
  });

  it('lets the creator rotate the invite token without a function', async () => {
    await assertSucceeds(
      updateDoc(doc(as(ALICE), 'groups', GROUP_ID), {
        inviteToken: 'y'.repeat(24),
        inviteTokenExpiresAt: futureTimestamp(),
      }),
    );
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a name past the 60 char cap', { name: 'x'.repeat(61) }],
    ['a non-string name', { name: 12345 }],
    ['rotating to a guessable short token', { inviteToken: 'abc' }],
    ['a non-timestamp expiry', { inviteTokenExpiresAt: 'next week' }],
  ])('rejects %s even from the creator', async (_label, patch) => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), patch));
  });

  it('accepts a rename right at the 60 char cap', async () => {
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { name: 'x'.repeat(60) }));
  });

  it('blocks a non-creator member from editing the group', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID), { name: 'hijacked' }));
  });

  it.each([
    ['balances', { balances: { [SLOT_ALICE]: 999999 } }],
    ['status', { status: 'closed' }],
    ['uids', { uids: [ALICE, BOB, STRANGER] }],
    ['balancesZero', { balancesZero: false }],
    ['zeroSince', { zeroSince: Timestamp.now() }],
  ])('blocks the creator from writing %s', async (_label, patch) => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), patch));
  });

  it('lets the creator switch fewest payments on and off', async () => {
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { simplifyDebts: true }));
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { simplifyDebts: false }));
  });

  it('rejects a non-boolean fewest-payments value', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { simplifyDebts: 'yes' }));
  });

  it('blocks a non-creator member from changing fewest payments', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID), { simplifyDebts: true }));
  });

  it('blocks the creator from writing the pairs map', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { pairs: { [`${SLOT_ALICE}|${SLOT_BOB}`]: 5000 } }));
  });

  it('blocks group deletion outright', async () => {
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID)));
  });
});

describe('group creation sequence', () => {
  // Regression: rules `get()` reads committed state, so a batch holding both
  // the group and its members evaluates the member writes against a group that
  // does not exist yet. The client must write the group first.
  it('rejects members batched together with the group they belong to', async () => {
    const db = as(CAROL);
    const gRef = doc(db, 'groups', 'batched');
    const batch = writeBatch(db);
    batch.set(gRef, groupDocData({ createdBy: CAROL, uids: [CAROL] }));
    batch.set(doc(db, 'groups', 'batched', 'members', 'm1'), {
      name: 'Carol', uid: null, photoURL: null, claimedAt: null, createdAt: Timestamp.now(),
    });
    await assertFails(batch.commit());
  });

  it('accepts the group first, then a batch of unclaimed slots', async () => {
    const db = as(CAROL);
    const gRef = doc(db, 'groups', 'sequenced');
    await assertSucceeds(setDoc(gRef, groupDocData({ createdBy: CAROL, uids: [CAROL] })));

    const batch = writeBatch(db);
    for (const [id, name] of [['m1', 'Carol'], ['m2', 'Dev']] as const) {
      batch.set(doc(db, 'groups', 'sequenced', 'members', id), {
        name, uid: null, photoURL: null, claimedAt: null, createdAt: Timestamp.now(),
      });
    }
    await assertSucceeds(batch.commit());
  });

  // The creator's own slot is no exception: `uid` is joinGroup's to write, so
  // the client creates it empty and then claims it through the function.
  it('rejects the creator pre-claiming their own slot', async () => {
    const db = as(CAROL);
    await assertSucceeds(setDoc(doc(db, 'groups', 'own-slot'), groupDocData({ createdBy: CAROL, uids: [CAROL] })));
    await assertFails(
      setDoc(doc(db, 'groups', 'own-slot', 'members', 'm-carol'), {
        name: 'Carol', uid: CAROL, photoURL: null, claimedAt: Timestamp.now(), createdAt: Timestamp.now(),
      }),
    );
  });
});

describe('members', () => {
  it('lets a member list the slots', async () => {
    await assertSucceeds(getDocs(collection(as(BOB), 'groups', GROUP_ID, 'members')));
  });

  it('blocks strangers from listing slots', async () => {
    await assertFails(getDocs(collection(as(STRANGER), 'groups', GROUP_ID, 'members')));
  });

  it('lets the creator add an unclaimed slot', async () => {
    await assertSucceeds(
      setDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', 'm-new'), {
        name: 'Dev', uid: null, photoURL: null, claimedAt: null, createdAt: Timestamp.now(),
      }),
    );
  });

  it('blocks a slot that arrives pre-claimed', async () => {
    await assertFails(
      setDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', 'm-bad'), {
        name: 'Dev', uid: CAROL, photoURL: null, claimedAt: Timestamp.now(), createdAt: Timestamp.now(),
      }),
    );
  });

  it('blocks a non-creator member from adding slots', async () => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', 'm-bob-added'), {
        name: 'Plus one', uid: null, photoURL: null, claimedAt: null, createdAt: Timestamp.now(),
      }),
    );
  });

  it('blocks anyone from claiming a slot by direct write', async () => {
    await assertFails(updateDoc(doc(as(CAROL), 'groups', GROUP_ID, 'members', SLOT_GHOST), { uid: CAROL }));
  });

  it('blocks the creator from reassigning a claimed slot', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', SLOT_BOB), { uid: ALICE }));
  });

  it('lets a claimer rename their own slot', async () => {
    await assertSucceeds(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { name: 'Bobby' }));
  });

  it.each([
    ['an empty slot name', ''],
    ['a slot name past the 40 char cap', 'x'.repeat(41)],
  ])('rejects renaming yourself to %s', async (_label, name) => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { name }));
  });

  it('blocks the creator renaming a slot to an empty string', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', SLOT_GHOST), { name: '' }));
  });

  it('blocks a member from renaming someone else slot', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_ALICE), { name: 'Nope' }));
  });

  it('blocks slot deletion from the client entirely, claimed or not', async () => {
    // removeMember has to prove the member appears in no expense and shrink
    // group.uids — neither is expressible in rules.
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', SLOT_GHOST)));
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', SLOT_BOB)));
  });
});

describe('home page: collection-group membership query', () => {
  // The home page finds every group you are in with one collectionGroup query
  // over `members`. Collection-group queries are NOT matched by the
  // /groups/{groupId}/members/{memberId} rule — they need a recursive wildcard.
  it('lets a signed-in user find their own slots across all groups', async () => {
    await assertSucceeds(
      getDocs(query(collectionGroup(as(BOB), 'members'), where('uid', '==', BOB))),
    );
  });

  it('returns exactly the caller slots', async () => {
    const snap = await getDocs(query(collectionGroup(as(BOB), 'members'), where('uid', '==', BOB)));
    expect(snap.docs.map((d) => d.id)).toEqual([SLOT_BOB]);
    expect(snap.docs[0]?.ref.parent.parent?.id).toBe(GROUP_ID);
  });

  it('blocks an unfiltered sweep of everyone slots', async () => {
    await assertFails(getDocs(collectionGroup(as(BOB), 'members')));
  });

  it('blocks querying for someone else slots', async () => {
    await assertFails(
      getDocs(query(collectionGroup(as(BOB), 'members'), where('uid', '==', ALICE))),
    );
  });
});

describe('expenses: create', () => {
  it('accepts a member expense whose splits add up', async () => {
    await assertSucceeds(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'e1'), expenseData({ createdBy: BOB, paidBy: SLOT_BOB })),
    );
  });

  it('rejects splits that do not add up to the total', async () => {
    await assertFails(
      setDoc(
        doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'e2'),
        expenseData({
          splits: [
            { memberId: SLOT_ALICE, input: 1, owedPaise: 15000 },
            { memberId: SLOT_BOB, input: 1, owedPaise: 14999 },
          ],
        }),
      ),
    );
  });

  it('rejects a zero or negative amount', async () => {
    await assertFails(
      setDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'e3'), expenseData({ amountPaise: 0, splits: [] })),
    );
  });

  it('rejects createdBy spoofing', async () => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'e4'), expenseData({ createdBy: ALICE })),
    );
  });

  it('rejects strangers outright', async () => {
    await assertFails(
      setDoc(doc(as(STRANGER), 'groups', GROUP_ID, 'expenses', 'e5'), expenseData({ createdBy: STRANGER })),
    );
  });
});

describe('expenses: fields added after launch', () => {
  // The whole point of these being optional: data written before they existed
  // must keep working, including through an edit, which sends the full doc.
  it('accepts an expense with no note, time or location at all', async () => {
    await assertSucceeds(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'legacy'), expenseData({ createdBy: BOB, paidBy: SLOT_BOB })),
    );
  });

  it('still accepts a receipt patch on an expense that predates these fields', async () => {
    await seedExpense(env, 'old-shape', { paidBy: SLOT_BOB, createdBy: BOB });
    await assertSucceeds(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'old-shape'), { receiptStatus: 'pending' }),
    );
  });

  it('accepts explicit nulls', async () => {
    await assertSucceeds(
      setDoc(
        doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'nulls'),
        expenseData({ createdBy: BOB, paidBy: SLOT_BOB, note: null, time: null, location: null }),
      ),
    );
  });

  it('accepts a full note, time and location', async () => {
    await assertSucceeds(
      setDoc(
        doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'full'),
        expenseData({
          createdBy: BOB,
          paidBy: SLOT_BOB,
          note: 'Split the biryani, Dev paid the tip separately',
          time: '19:05',
          location: { lat: 19.076, lng: 72.8777, accuracy: 12.5, name: null },
        }),
      ),
    );
  });

  it.each([
    ['a note past 500 chars', { note: 'x'.repeat(501) }],
    ['a non-string note', { note: 42 }],
    ['a 25-hour time', { time: '25:00' }],
    ['a malformed time', { time: '7pm' }],
    ['a time without a leading zero', { time: '9:05' }],
    ['an out-of-range latitude', { location: { lat: 91, lng: 0, accuracy: null, name: null } }],
    ['an out-of-range longitude', { location: { lat: 0, lng: 181, accuracy: null, name: null } }],
    ['a non-numeric coordinate', { location: { lat: 'here', lng: 0, accuracy: null, name: null } }],
    ['smuggled extra keys in location', { location: { lat: 0, lng: 0, accuracy: null, name: null, note: 'x'.repeat(600) } }],
  ])('rejects %s', async (_label, patch) => {
    await assertFails(
      setDoc(
        doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'bad'),
        expenseData({ createdBy: BOB, paidBy: SLOT_BOB, ...patch }),
      ),
    );
  });
});

describe('expenses: category', () => {
  const create = (data: Record<string, unknown>) =>
    setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'tagged'), data);

  it.each([
    ['a preset', 'food'],
    ['a custom name with an emoji', '🎢 Rides'],
    ['the 30-character cap', 'x'.repeat(30)],
    ['null', null],
  ])('accepts %s', async (_label, category) => {
    await assertSucceeds(create(expenseData({ createdBy: BOB, paidBy: SLOT_BOB, category })));
  });

  it.each([
    ['an empty string', ''],
    ['31 characters', 'x'.repeat(31)],
    ['a non-string', 7],
    ['a list of tags', ['food']],
  ])('rejects %s', async (_label, category) => {
    await assertFails(create(expenseData({ createdBy: BOB, paidBy: SLOT_BOB, category })));
  });

  it('rejects a category on a payment', async () => {
    await assertFails(
      create(
        expenseData({
          type: 'settlement',
          createdBy: BOB,
          paidBy: SLOT_BOB,
          splitType: 'amount',
          amountPaise: 75000,
          splits: [{ memberId: SLOT_ALICE, input: 75000, owedPaise: 75000 }],
          category: 'food',
        }),
      ),
    );
  });

  it('fits the expression budget with every optional field and 20 splits', async () => {
    const splits = Array.from({ length: 20 }, (_, i) => ({ memberId: `m${i}`, input: 1, owedPaise: 500 }));
    await assertSucceeds(
      create(
        expenseData({
          createdBy: BOB,
          paidBy: SLOT_BOB,
          amountPaise: 10_000,
          splits,
          note: 'All the things',
          time: '19:05',
          location: { lat: 19.076, lng: 72.8777, accuracy: 12.5, name: null },
          unconfirmed: true,
          category: '🎢 Rides',
        }),
      ),
    );
  });
});

describe('expenses: settlement transfers', () => {
  const settlement = (parts: unknown, overrides: Record<string, unknown> = {}) =>
    expenseData({
      type: 'settlement',
      description: 'Settled up',
      createdBy: BOB,
      paidBy: SLOT_BOB,
      splitType: 'amount',
      amountPaise: 75000,
      splits: [{ memberId: SLOT_ALICE, input: 75000, owedPaise: 75000 }],
      parts,
      ...overrides,
    });
  const create = (data: Record<string, unknown>) =>
    setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'batch'), data);

  it('accepts a payment made of several transfers that sum to the amount', async () => {
    await assertSucceeds(
      create(settlement([{ amountPaise: 50000, note: 'UPI 4821' }, { amountPaise: 25000, note: null }])),
    );
  });

  it('accepts the cap of 20 transfers', async () => {
    const parts = Array.from({ length: 20 }, (_, i) => ({ amountPaise: i === 0 ? 75000 - 19 * 100 : 100 }));
    await assertSucceeds(create(settlement(parts)));
  });

  it('still accepts a payment with no breakdown, absent or null', async () => {
    await assertSucceeds(create(settlement(null)));
  });

  it.each([
    ['a single transfer', [{ amountPaise: 75000 }]],
    ['21 transfers', Array.from({ length: 21 }, (_, i) => ({ amountPaise: i === 0 ? 75000 - 20 * 100 : 100 }))],
    ['a non-list', { amountPaise: 75000 }],
  ])('rejects %s', async (_label, parts) => {
    await assertFails(create(settlement(parts)));
  });

  it('checks shape only, not the sum — the app hides a breakdown that does not add up', async () => {
    // Pinned on purpose: per-transfer checks exceed the rules' 1000-expression
    // budget past ~7 transfers. Balances never read parts; usableParts() does
    // the full check at display time and updateExpense on every edit.
    await assertSucceeds(create(settlement([{ amountPaise: 50000 }, { amountPaise: 1 }])));
  });

  it('rejects a breakdown on an ordinary expense', async () => {
    await assertFails(
      setDoc(
        doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'not-a-payment'),
        expenseData({
          createdBy: BOB,
          paidBy: SLOT_BOB,
          parts: [{ amountPaise: 15000 }, { amountPaise: 15000 }],
        }),
      ),
    );
  });
});

describe('expenses: ownership', () => {
  beforeEach(async () => {
    // Paid by Bob, recorded by Alice.
    await seedExpense(env, 'paid-by-bob', { paidBy: SLOT_BOB, createdBy: ALICE });
    // Paid by an unclaimed slot, recorded by Alice.
    await seedExpense(env, 'paid-by-ghost', {
      paidBy: SLOT_GHOST,
      createdBy: ALICE,
      splits: [
        { memberId: SLOT_ALICE, input: 1, owedPaise: 15000 },
        { memberId: SLOT_GHOST, input: 1, owedPaise: 15000 },
      ],
    });
  });

  it('blocks content edits from the client even by the payer', async () => {
    // updateExpense owns this path so the history snapshot cannot be skipped.
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), { description: 'Late dinner' }),
    );
  });

  it.each([
    ['description', { description: 'Sneaky' }],
    ['amountPaise', { amountPaise: 50000 }],
    ['paidBy', { paidBy: SLOT_ALICE }],
    ['createdBy', { createdBy: BOB }],
    ['note', { note: 'added quietly' }],
  ])('blocks a client patch of %s', async (_label, patch) => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), patch));
  });

  it('still lets the payer patch receipt fields directly', async () => {
    // The upload runs in the background after saving and retries on failure,
    // so it must not need a round trip through a function.
    await assertSucceeds(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), {
        receiptStatus: 'uploaded',
        receiptPath: `receipts/${GROUP_ID}/paid-by-bob.webp`,
      }),
    );
  });

  it('lets the recorder patch receipts while the payer slot is unclaimed', async () => {
    await assertSucceeds(
      updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'paid-by-ghost'), { receiptStatus: 'failed' }),
    );
  });

  it('blocks a non-owner from touching receipt fields', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-ghost'), { receiptStatus: 'failed' }),
    );
  });

  it('lets the recorder attach a receipt after the payer has claimed their slot', async () => {
    // Alice recorded it and holds the paper receipt; Bob paid and owns it.
    await assertSucceeds(
      updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), {
        receiptStatus: 'pending',
        receiptPath: null,
      }),
    );
  });

  it('gives the recorder receipt fields only, never content', async () => {
    await assertFails(
      updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), { description: 'Mine now' }),
    );
  });

  it('blocks a member who neither paid nor recorded from touching receipt fields', async () => {
    await seedExpense(env, 'alice-own', { paidBy: SLOT_ALICE, createdBy: ALICE });
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'alice-own'), { receiptStatus: 'failed' }),
    );
  });

  it('blocks smuggling a money change alongside a receipt patch', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), {
        receiptStatus: 'uploaded',
        amountPaise: 1,
      }),
    );
  });

  const receiptEntry = (n = 1) => ({ path: null, status: 'pending', addedAt: n, updatedAt: serverTimestamp() });

  it('lets the payer attach more receipts, one entry per file', async () => {
    const ref = doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob');
    await assertSucceeds(updateDoc(ref, { 'receipts.abc123': receiptEntry(1), updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(ref, {
        'receipts.abc123': { path: `receipts/${GROUP_ID}/paid-by-bob_abc123.webp`, status: 'uploaded', addedAt: 1 },
      }),
    );
  });

  it('lets the recorder attach and remove a receipt entry', async () => {
    const ref = doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'paid-by-bob');
    await assertSucceeds(updateDoc(ref, { 'receipts.abc123': receiptEntry() }));
    await assertSucceeds(updateDoc(ref, { 'receipts.abc123': deleteField() }));
  });

  it('caps receipts at ten files', async () => {
    const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`r0000${i}`, receiptEntry(i)]));
    await seedExpense(env, 'full', { paidBy: SLOT_BOB, createdBy: BOB, receipts: ten });
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'full'), { 'receipts.one111': receiptEntry(11) }),
    );
    // Removing one, or replacing one in place, is still fine at the limit.
    await assertSucceeds(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'full'), { 'receipts.r00000': receiptEntry(0) }),
    );
  });

  it('only accepts receipts as a map', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), { receipts: ['receipts/x.webp'] }),
    );
  });

  it('blocks a member who neither paid nor recorded from attaching receipts', async () => {
    await seedExpense(env, 'alice-own2', { paidBy: SLOT_ALICE, createdBy: ALICE });
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'alice-own2'), { 'receipts.abc123': receiptEntry() }),
    );
  });

  it('lets the payer attach proof to a payment', async () => {
    await seedExpense(env, 'payment', {
      type: 'settlement',
      paidBy: SLOT_BOB,
      createdBy: BOB,
      splitType: 'amount',
      splits: [{ memberId: SLOT_ALICE, input: 30000, owedPaise: 30000 }],
    });
    await assertSucceeds(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'payment'), { 'receipts.abc123': receiptEntry() }),
    );
  });

  it('blocks smuggling a money change alongside a receipts patch', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), {
        'receipts.abc123': receiptEntry(),
        amountPaise: 1,
      }),
    );
  });

  it('blocks hard deletes even by the payer — deletes are soft, through updateExpense', async () => {
    await assertFails(deleteDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob')));
  });

  it('blocks hard deletes by the group creator too', async () => {
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'paid-by-bob')));
  });

  it('blocks soft-deleting by writing deletedAt directly', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'paid-by-bob'), {
        deletedAt: serverTimestamp(),
        deletedBy: BOB,
      }),
    );
  });

  it.each([
    ['deletedAt', { deletedAt: Timestamp.now() }],
    ['deletedBy', { deletedBy: BOB }],
  ])('blocks creating an expense that is already deleted (%s)', async (_label, overrides) => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'pre-deleted'), expenseData({ createdBy: BOB, ...overrides })),
    );
  });
});

describe('closed groups are read-only', () => {
  beforeEach(async () => {
    await seedGroup(env, { status: 'closed', balancesZero: true });
    await seedExpense(env, 'old', { paidBy: SLOT_BOB, createdBy: BOB });
  });

  it('still allows reads', async () => {
    await assertSucceeds(getDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'old')));
  });

  it('blocks new expenses', async () => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'new'), expenseData({ createdBy: BOB, paidBy: SLOT_BOB })),
    );
  });

  it('blocks attaching more receipts too', async () => {
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'old'), {
        'receipts.abc123': { path: null, status: 'pending', addedAt: 1 },
      }),
    );
  });

  it('blocks even a receipt patch by the payer', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'old'), { receiptStatus: 'failed' }));
  });

  it('blocks deletes by the creator', async () => {
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'old')));
  });

  it('blocks renaming your own slot', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { name: 'Bobby' }));
  });

  it('blocks group edits', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { name: 'Reopened' }));
  });
});

describe('soft-deleted groups are read-only', () => {
  beforeEach(async () => {
    await seedGroup(env, { status: 'deleted', deletedAt: Timestamp.now(), deletedBy: ALICE, statusBeforeDelete: 'active' });
    await seedExpense(env, 'old', { paidBy: SLOT_BOB, createdBy: BOB });
  });

  it('still lets members read it', async () => {
    await assertSucceeds(getDoc(doc(as(BOB), 'groups', GROUP_ID)));
    await assertSucceeds(getDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'old')));
  });

  it('blocks new expenses, comments and edits', async () => {
    await assertFails(setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'new'), expenseData({ createdBy: BOB, paidBy: SLOT_BOB })));
    await assertFails(addDoc(collection(as(BOB), 'groups', GROUP_ID, 'comments'), { expenseId: 'old', uid: BOB, text: 'hi', createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { name: 'Back' }));
  });

  it('blocks the creator from un-deleting it by writing status directly', async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { status: 'active' }));
  });

  it('blocks deleting the group doc from a client', async () => {
    await assertFails(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID)));
  });
});

describe('expenses: not confirmed', () => {
  it('accepts an expense flagged as not confirmed', async () => {
    await assertSucceeds(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'unsure'), expenseData({ createdBy: BOB, unconfirmed: true })),
    );
  });

  it('still accepts expenses without the flag, as every old one is', async () => {
    await assertSucceeds(setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'plain'), expenseData({ createdBy: BOB })));
  });

  it('rejects a flag that is not a boolean', async () => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'bad'), expenseData({ createdBy: BOB, unconfirmed: 'yes' })),
    );
  });

  it('keeps confirming out of direct client writes — it goes through updateExpense, with history', async () => {
    await seedExpense(env, 'unsure', { paidBy: SLOT_BOB, createdBy: ALICE, unconfirmed: true });
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'unsure'), { unconfirmed: false }));
  });
});

describe('comments', () => {
  const comments = (uid: string) => collection(as(uid), 'groups', GROUP_ID, 'comments');
  const comment = (uid: string, overrides: Record<string, unknown> = {}) => ({
    expenseId: 'dinner',
    uid,
    text: 'I think Bilal paid this one?',
    createdAt: serverTimestamp(),
    ...overrides,
  });

  beforeEach(async () => {
    await seedExpense(env, 'dinner');
  });

  it('lets any member comment on an expense', async () => {
    await assertSucceeds(addDoc(comments(BOB), comment(BOB)));
  });

  it('lets any member read comments, and nobody else', async () => {
    await assertSucceeds(getDocs(comments(ALICE)));
    await assertFails(getDocs(collection(as(STRANGER), 'groups', GROUP_ID, 'comments')));
  });

  it('blocks comments from outside the group', async () => {
    await assertFails(addDoc(collection(as(STRANGER), 'groups', GROUP_ID, 'comments'), comment(STRANGER)));
  });

  it('blocks posting as someone else', async () => {
    await assertFails(addDoc(comments(BOB), comment(ALICE)));
  });

  it.each([
    ['an empty comment', { text: '' }],
    ['a whitespace-only comment', { text: '   ' }],
    ['a comment over 1000 characters', { text: 'x'.repeat(1001) }],
    ['a comment on an expense that does not exist', { expenseId: 'nope' }],
    ['a back-dated comment', { createdAt: Timestamp.fromMillis(Date.now() - 86_400_000) }],
    ['extra fields', { pinned: true }],
  ])('rejects %s', async (_label, overrides) => {
    await assertFails(addDoc(comments(BOB), comment(BOB, overrides)));
  });

  it('accepts exactly 1000 characters', async () => {
    await assertSucceeds(addDoc(comments(BOB), comment(BOB, { text: 'x'.repeat(1000) })));
  });

  it('never allows editing a comment', async () => {
    const ref = await addDoc(comments(BOB), comment(BOB));
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'comments', ref.id), { text: 'changed' }));
  });

  it('lets the author delete their comment, and the group creator delete any', async () => {
    const mine = await addDoc(comments(BOB), comment(BOB));
    await assertSucceeds(deleteDoc(doc(as(BOB), 'groups', GROUP_ID, 'comments', mine.id)));

    const another = await addDoc(comments(BOB), comment(BOB));
    await assertSucceeds(deleteDoc(doc(as(ALICE), 'groups', GROUP_ID, 'comments', another.id)));
  });

  it('blocks another member from deleting your comment', async () => {
    const ref = await addDoc(comments(ALICE), comment(ALICE));
    await assertFails(deleteDoc(doc(as(BOB), 'groups', GROUP_ID, 'comments', ref.id)));
  });

  it('makes comments read-only once the group is closed', async () => {
    const ref = await addDoc(comments(BOB), comment(BOB));
    await env.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'groups', GROUP_ID), { status: 'closed' });
    });
    await assertFails(addDoc(comments(BOB), comment(BOB)));
    await assertFails(deleteDoc(doc(as(BOB), 'groups', GROUP_ID, 'comments', ref.id)));
    await assertSucceeds(getDocs(comments(BOB)));
  });
});

describe('last-seen markers', () => {
  const seen = (uid: string, owner = uid) => doc(as(uid), 'users', owner, 'seen', GROUP_ID);

  it('lets you record and read when you last looked at a group', async () => {
    await assertSucceeds(setDoc(seen(BOB), { at: serverTimestamp() }));
    await assertSucceeds(getDoc(seen(BOB)));
  });

  it('keeps it private from other members', async () => {
    await assertSucceeds(setDoc(seen(BOB), { at: serverTimestamp() }));
    await assertFails(getDoc(seen(ALICE, BOB)));
  });

  it('blocks writing someone else\'s', async () => {
    await assertFails(setDoc(seen(ALICE, BOB), { at: serverTimestamp() }));
  });

  it('blocks a client-chosen time, so it cannot be pushed into the future', async () => {
    await assertFails(setDoc(seen(BOB), { at: Timestamp.fromMillis(Date.now() + 86_400_000) }));
  });

  it('blocks extra fields', async () => {
    await assertFails(setDoc(seen(BOB), { at: serverTimestamp(), note: 'x' }));
  });
});

describe('push devices and notification settings', () => {
  const device = (uid: string, owner = uid, id = 'd1') => doc(as(uid), 'users', owner, 'devices', id);
  const prefs = (uid: string, owner = uid) => doc(as(uid), 'users', owner, 'settings', 'notifications');
  const ok = { token: 'fcm-token-abc', platform: 'android', updatedAt: serverTimestamp() };

  it('lets you register, refresh, read and remove your own device', async () => {
    await assertSucceeds(setDoc(device(BOB), ok));
    await assertSucceeds(setDoc(device(BOB), { ...ok, token: 'rotated' }));
    await assertSucceeds(getDoc(device(BOB)));
    await assertSucceeds(deleteDoc(device(BOB)));
  });

  it('keeps devices private', async () => {
    await assertSucceeds(setDoc(device(BOB), ok));
    await assertFails(getDoc(device(ALICE, BOB)));
    await assertFails(setDoc(device(ALICE, BOB, 'd2'), ok));
    await assertFails(deleteDoc(device(ALICE, BOB)));
  });

  it.each([
    ['an empty token', { token: '' }],
    ['an unknown platform', { platform: 'fridge' }],
    ['a client-chosen time', { updatedAt: Timestamp.now() }],
    ['extra fields', { pushedTo: 'everyone' }],
  ])('rejects a device with %s', async (_label, overrides) => {
    await assertFails(setDoc(device(BOB), { ...ok, ...overrides }));
  });

  it('lets you set your own notification choices, and nobody else', async () => {
    await assertSucceeds(setDoc(prefs(BOB), { comments: false, expenses: true, groups: false }));
    await assertSucceeds(getDoc(prefs(BOB)));
    await assertFails(getDoc(prefs(ALICE, BOB)));
    await assertFails(setDoc(prefs(ALICE, BOB), { comments: false }));
  });

  it('rejects unknown kinds or non-boolean values', async () => {
    await assertFails(setDoc(prefs(BOB), { marketing: true }));
    await assertFails(setDoc(prefs(BOB), { comments: 'off' }));
  });

    it('lets you mute groups and set quiet hours', async () => {
    const quiet = { from: '22:00', to: '08:00', timeZone: 'Asia/Kolkata' };
    await assertSucceeds(setDoc(prefs(BOB), { mutedGroups: [GROUP_ID], quiet }));
    await assertSucceeds(setDoc(prefs(BOB), { quiet: null }, { merge: true }));
  });

  it.each([
    ['a muted list that is not a list', { mutedGroups: 'all' }],
    ['a time that is no time', { quiet: { from: '25:00', to: '08:00', timeZone: 'Asia/Kolkata' } }],
    ['quiet hours without a time zone', { quiet: { from: '22:00', to: '08:00' } }],
    ['anything extra in quiet hours', { quiet: { from: '22:00', to: '08:00', timeZone: 'UTC', days: [1] } }],
  ])('rejects %s', async (_label, data) => {
    await assertFails(setDoc(prefs(BOB), data));
  });

  it('allows no other settings documents', async () => {
    await assertFails(setDoc(doc(as(BOB), 'users', BOB, 'settings', 'other'), { comments: false }));
  });
});

describe('history and internals', () => {
  beforeEach(async () => {
    await seedExpense(env, 'e-hist', { paidBy: SLOT_BOB, createdBy: BOB });
  });

  it('blocks clients writing history at all — updateExpense owns it', async () => {
    await assertFails(
      setDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h1'), {
        editedBy: BOB, editedAt: Timestamp.now(), before: { description: 'Dinner' },
      }),
    );
  });

  it('lets any member read history', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h0'), {
        editedBy: BOB, editedAt: Timestamp.now(), before: { description: 'Dinner' },
      });
    });
    await assertSucceeds(getDoc(doc(as(ALICE), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h0')));
  });

  it('makes history append-only', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h3'), {
        editedBy: BOB, editedAt: Timestamp.now(), before: {},
      });
    });
    await assertFails(
      updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h3'), { editedBy: ALICE }),
    );
    await assertFails(deleteDoc(doc(as(BOB), 'groups', GROUP_ID, 'expenses', 'e-hist', 'history', 'h3')));
  });

  it('hides the trigger idempotency markers from clients', async () => {
    await assertFails(getDoc(doc(as(ALICE), 'groups', GROUP_ID, '_events', 'evt-1')));
    await assertFails(setDoc(doc(as(ALICE), 'groups', GROUP_ID, '_events', 'evt-2'), { spoof: true }));
  });
});

describe('users: UPI id', () => {
  const profile = { displayName: 'Alice', photoURL: null };

  it('lets you set, change and clear your own UPI id', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE), { ...profile, upiId: 'alice@oksbi' }));
    await assertSucceeds(updateDoc(doc(as(ALICE), 'users', ALICE), { upiId: 'alice.j-1@ybl' }));
    await assertSucceeds(updateDoc(doc(as(ALICE), 'users', ALICE), { upiId: null }));
  });

  it.each([['no @', 'alice'], ['a bare @', '@upi'], ['spaces', 'alice j@upi'], ['a number', 12345]])(
    'rejects %s as a UPI id',
    async (_label, upiId) => {
      await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE), profile));
      await assertFails(updateDoc(doc(as(ALICE), 'users', ALICE), { upiId }));
    },
  );
});

describe("members: 'all my expenses are in'", () => {
  it('lets a claimer tick and untick their own slot with a server time', async () => {
    await assertSucceeds(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { allInAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { allInAt: null }));
  });

  it('rejects a client-chosen time', async () => {
    await assertFails(updateDoc(doc(as(BOB), 'groups', GROUP_ID, 'members', SLOT_BOB), { allInAt: Timestamp.now() }));
  });

  it("blocks ticking someone else's slot, even for the creator", async () => {
    await assertFails(updateDoc(doc(as(ALICE), 'groups', GROUP_ID, 'members', SLOT_BOB), { allInAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(CAROL), 'groups', GROUP_ID, 'members', SLOT_BOB), { allInAt: serverTimestamp() }));
  });
});

describe('notification settings: weekly digest', () => {
  it('accepts the digest switch', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'users', ALICE, 'settings', 'notifications'), { digest: false }));
  });
});

describe('tabs', () => {
  const tabData = (overrides: Record<string, unknown> = {}) => ({
    name: 'Dorm restaurant',
    createdBy: ALICE,
    status: 'open',
    days: [],
    paidPaise: null,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    settledAt: null,
    ...overrides,
  });
  const tabRef = (uid: string) => doc(as(uid), 'groups', GROUP_ID, 'tabs', 'tab-1');
  const seedTab = (overrides: Record<string, unknown> = {}) =>
    env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'groups', GROUP_ID, 'tabs', 'tab-1'), tabData(overrides));
    });
  const day = { date: '2026-12-01', items: 'thali, chai', pricePaise: null };
  const bill = {
    id: 'b1', date: '2026-12-01', time: '13:30', label: 'Lunch',
    items: [{ name: 'Thali', category: 'food', pricePaise: 40000 }, { name: 'Beer', category: 'drinks', pricePaise: null }],
  };
  const newTabData = (overrides: Record<string, unknown> = {}) => {
    const { days: _days, ...rest } = tabData();
    return { ...rest, bills: [], startDate: '2026-12-01', endDate: null, ...overrides };
  };

  it('lets a member open a tab and log days', async () => {
    await assertSucceeds(setDoc(tabRef(ALICE), tabData()));
    await assertSucceeds(updateDoc(tabRef(BOB), { days: [day], updatedAt: Timestamp.now() }));
  });

  it('lets a member open a tab with a start date and log bills', async () => {
    await assertSucceeds(setDoc(tabRef(ALICE), newTabData()));
    await assertSucceeds(updateDoc(tabRef(BOB), { bills: [bill], startDate: '2026-11-30', updatedAt: Timestamp.now() }));
  });

  it('rewrites a tab saved as days into bills', async () => {
    await seedTab({ days: [day] });
    await assertSucceeds(updateDoc(tabRef(ALICE), { bills: [bill], days: deleteField(), updatedAt: Timestamp.now() }));
  });

  it.each([
    ['a malformed start date', { startDate: '1 Dec' }],
    ['bills already logged', { bills: [bill] }],
    ['bills that are not a list', { bills: {} }],
  ])('refuses opening a tab with %s', async (_label, overrides) => {
    await assertFails(setDoc(tabRef(ALICE), newTabData(overrides)));
  });

  it.each([
    ['a stranger', STRANGER, tabData({ createdBy: STRANGER })],
    ['someone else as creator', ALICE, tabData({ createdBy: BOB })],
    ['an already settled tab', ALICE, tabData({ status: 'settled' })],
    ['an extra field', ALICE, tabData({ balances: {} })],
  ])('refuses creating %s', async (_label, uid, data) => {
    await assertFails(setDoc(tabRef(uid), data));
  });

  it('settles: one expense per day and the tab closed, in one batch', async () => {
    const days = Array.from({ length: 31 }, (_, i) => ({ ...day, date: `2026-12-${String(i + 1).padStart(2, '0')}` }));
    await seedTab({ days });
    const db = as(ALICE);
    const batch = writeBatch(db);
    for (const d of days) {
      batch.set(doc(collection(db, 'groups', GROUP_ID, 'expenses')), expenseData({ date: d.date, tabId: 'tab-1' }));
    }
    batch.update(doc(db, 'groups', GROUP_ID, 'tabs', 'tab-1'), {
      status: 'settled', paidPaise: 930000, endDate: '2026-12-31', expenseIds: ['e1', 'e2'],
      settle: { paidBy: SLOT_ALICE, splitWith: [SLOT_ALICE], paidPaise: 930000 },
      settledAt: Timestamp.now(), updatedAt: Timestamp.now(),
    });
    await assertSucceeds(batch.commit());
  });

  it('accepts a tab link on an expense only as a short string', async () => {
    const col = collection(as(ALICE), 'groups', GROUP_ID, 'expenses');
    await assertSucceeds(addDoc(col, expenseData({ tabId: 'tab-1' })));
    await assertFails(addDoc(col, expenseData({ tabId: 42 })));
  });

  it('keeps a settled tab read-only', async () => {
    await seedTab({ status: 'settled', paidPaise: 100 });
    await assertFails(updateDoc(tabRef(ALICE), { days: [day] }));
    await assertFails(deleteDoc(tabRef(ALICE)));
    await assertSucceeds(getDoc(tabRef(BOB)));
  });

  it('lets only whoever opened it delete an open tab', async () => {
    await seedTab();
    await assertFails(deleteDoc(tabRef(BOB)));
    await assertSucceeds(deleteDoc(tabRef(ALICE)));
  });

  it('freezes tabs once the group closes', async () => {
    await seedGroup(env, { status: 'closed', balancesZero: true });
    await seedTab();
    await assertFails(updateDoc(tabRef(ALICE), { days: [day] }));
  });
});

describe('users: how you are paid', () => {
  const payments = (uid: string, owner = uid) => doc(as(uid), 'users', owner, 'settings', 'payments');
  const method = { id: 'u', kind: 'upi', name: 'UPI', details: 'alice@oksbi' };

  it('is yours alone to read and write, even among group-mates', async () => {
    await assertSucceeds(setDoc(payments(ALICE), { methods: [method], defaultId: 'u' }));
    await assertSucceeds(setDoc(payments(ALICE), { methods: [method], defaultId: 'u', groups: { [GROUP_ID]: 'none' } }, { merge: true }));
    await assertSucceeds(setDoc(payments(ALICE), { methods: [method], defaultId: 'u', groups: { [GROUP_ID]: deleteField() } }, { merge: true }));
    await assertSucceeds(getDoc(payments(ALICE)));
    await assertFails(getDoc(payments(BOB, ALICE)));
    await assertFails(setDoc(payments(BOB, ALICE), { methods: [], defaultId: null }));
  });

  it('keeps to its outline', async () => {
    await assertFails(setDoc(payments(ALICE), { methods: 'x', defaultId: null }));
    await assertFails(setDoc(payments(ALICE), { methods: Array(11).fill(method), defaultId: 'u' }));
    await assertFails(setDoc(payments(ALICE), { methods: [], defaultId: 4 }));
    await assertFails(setDoc(payments(ALICE), { methods: [], defaultId: null, groups: [] }));
    await assertFails(setDoc(payments(ALICE), { methods: [], defaultId: null, extra: true }));
  });

  it('lets no client write where a member is paid: not the creator, not the member', async () => {
    const payTo = { kind: 'upi', name: 'UPI', details: 'thief@upi' };
    const slot = (uid: string, id: string) => doc(as(uid), 'groups', GROUP_ID, 'members', id);
    await assertFails(updateDoc(slot(ALICE, SLOT_BOB), { payTo }));
    await assertFails(updateDoc(slot(ALICE, SLOT_ALICE), { payTo }));
    await assertFails(updateDoc(slot(BOB, SLOT_BOB), { payTo }));
    const fresh = { name: 'Dev', uid: null, photoURL: null, claimedAt: null, createdAt: serverTimestamp() };
    await assertFails(setDoc(slot(ALICE, 'm-new'), { ...fresh, payTo }));
    await assertSucceeds(setDoc(slot(ALICE, 'm-new'), fresh));
  });
});

describe('users: which groups were trips', () => {
  const trips = (uid: string, owner = uid) => doc(as(uid), 'users', owner, 'settings', 'trips');

  it('is yours alone, and only that', async () => {
    await assertSucceeds(setDoc(trips(ALICE), { groups: { [GROUP_ID]: false } }, { merge: true }));
    await assertSucceeds(getDoc(trips(ALICE)));
    await assertFails(getDoc(trips(BOB, ALICE)));
    await assertFails(setDoc(trips(BOB, ALICE), { groups: {} }));
    await assertFails(setDoc(trips(ALICE), { groups: {}, extra: 1 }));
    await assertFails(setDoc(trips(ALICE), { groups: 'x' }));
  });
});

describe('misuse', () => {
  const block = (uid: string, untilMs: number) =>
    env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'blocked', uid), { until: Timestamp.fromMillis(untilMs) });
    });
  const junk = 'x'.repeat(10_000);
  const slot = (overrides: Record<string, unknown> = {}) => ({
    name: 'Dev', uid: null, photoURL: null, claimedAt: null, createdAt: Timestamp.now(), ...overrides,
  });
  const writes = (uid: string) => {
    const group = doc(as(uid), 'groups', GROUP_ID);
    return {
      group: () => addDoc(collection(as(uid), 'groups'), groupDocData({ createdBy: uid, uids: [uid] })),
      rename: () => updateDoc(group, { name: 'Renamed' }),
      slot: () => addDoc(collection(group, 'members'), slot()),
      expense: () => addDoc(collection(group, 'expenses'), expenseData({ createdBy: uid })),
      receipt: () => updateDoc(doc(group, 'expenses', 'dinner'), { receiptStatus: 'pending' }),
      comment: () => addDoc(collection(group, 'comments'), { expenseId: 'dinner', uid, text: 'Hi', createdAt: serverTimestamp() }),
      tab: () => addDoc(collection(group, 'tabs'), { name: 'Bar', createdBy: uid, status: 'open', bills: [], paidPaise: null }),
    };
  };

  beforeEach(() => seedExpense(env, 'dinner'));

  it.each(['group', 'rename', 'slot', 'expense', 'receipt', 'comment', 'tab'] as const)(
    'refuses a blocked person: %s, and lets them back in after',
    async (kind) => {
      await block(ALICE, Date.now() + 3_600_000);
      await assertFails(writes(ALICE)[kind]());
      await block(ALICE, Date.now() - 1000);
      await assertSucceeds(writes(ALICE)[kind]());
    },
  );

  it('blocks only that person, who can still read', async () => {
    await block(ALICE, Date.now() + 3_600_000);
    await assertSucceeds(getDoc(doc(as(ALICE), 'groups', GROUP_ID)));
    await assertSucceeds(writes(BOB).expense());
  });

  it('lets nobody unblock themselves or touch the counts', async () => {
    await block(ALICE, Date.now() + 3_600_000);
    await assertFails(deleteDoc(doc(as(ALICE), 'blocked', ALICE)));
    await assertFails(setDoc(doc(as(ALICE), 'blocked', BOB), { until: futureTimestamp() }));
    await assertFails(setDoc(doc(as(ALICE), '_writes', `${ALICE}_2026-01-01`), { count: 0 }));
  });

  it('refuses unlisted fields, which could hold anything', async () => {
    const db = as(ALICE);
    await assertFails(setDoc(doc(db, 'users', ALICE), { displayName: 'A', photoURL: null, createdAt: Timestamp.now(), junk }));
    await assertFails(addDoc(collection(db, 'groups'), groupDocData({ junk, uids: [ALICE] })));
    await assertFails(addDoc(collection(db, 'groups', GROUP_ID, 'members'), slot({ junk })));
    await assertFails(addDoc(collection(db, 'groups', GROUP_ID, 'expenses'), expenseData({ junk })));
  });

  it('refuses oversized values in listed fields', async () => {
    const db = as(ALICE);
    const receipts = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`r000${i}`, { path: null, status: 'pending', addedAt: i }]));
    await assertFails(setDoc(doc(db, 'users', ALICE), { displayName: 'A', photoURL: junk, createdAt: Timestamp.now() }));
    await assertFails(updateDoc(doc(db, 'groups', GROUP_ID), { inviteToken: junk }));
    await assertFails(updateDoc(doc(db, 'groups', GROUP_ID), { defaultSplit: junk }));
    await assertFails(updateDoc(doc(db, 'groups', GROUP_ID, 'members', SLOT_ALICE), { photoURL: junk }));
    for (const bad of [{ receipts }, { receiptPath: junk }, { date: junk }, { location: { lat: 1, lng: 1, name: junk } }]) {
      await assertFails(addDoc(collection(db, 'groups', GROUP_ID, 'expenses'), expenseData(bad)));
    }
  });

  it('still takes a default split', async () => {
    const defaultSplit = { type: 'portions', entries: [{ memberId: SLOT_ALICE, portions: 2 }] };
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { defaultSplit }));
    await assertSucceeds(updateDoc(doc(as(ALICE), 'groups', GROUP_ID), { defaultSplit: null }));
  });

  it("shows nobody else's profile, nor the list of everyone", async () => {
    await assertFails(getDoc(doc(as(ALICE), 'users', BOB)));
    await assertFails(getDocs(collection(as(ALICE), 'users')));
  });

  it('takes last-seen markers only for groups you are in', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'users', STRANGER, 'seen', GROUP_ID), { at: serverTimestamp() }));
  });

  it('fits the expression budget with every field, 20 splits, ten receipts and a lapsed block', async () => {
    await block(BOB, Date.now() - 1000);
    const receipts = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`r0000${i}`, { path: null, status: 'pending', addedAt: i }]));
    await assertSucceeds(
      addDoc(collection(as(BOB), 'groups', GROUP_ID, 'expenses'), expenseData({
        createdBy: BOB, paidBy: SLOT_BOB, amountPaise: 10_000,
        splits: Array.from({ length: 20 }, (_, i) => ({ memberId: `m${i}`, input: 1, owedPaise: 500 })),
        note: 'All the things', time: '19:05', category: '🎢 Rides', unconfirmed: true, tabId: 't1', receipts,
        location: { lat: 19.076, lng: 72.8777, accuracy: 12.5, name: 'Marine Drive' },
      })),
    );
  });

  it('settles a long tab in one batch', async () => {
    const db = as(ALICE);
    const tab = doc(db, 'groups', GROUP_ID, 'tabs', 'long');
    await assertSucceeds(setDoc(tab, { name: 'Bar', createdBy: ALICE, status: 'open', bills: [], paidPaise: null }));
    const batch = writeBatch(db);
    for (let i = 0; i < 240; i += 1) batch.set(doc(collection(db, 'groups', GROUP_ID, 'expenses')), expenseData({ tabId: 'long' }));
    batch.update(tab, { status: 'settled', paidPaise: 100 });
    await assertSucceeds(batch.commit());
  });
});
