import { describe, expect, it } from 'vitest';
import {
  involvedUids,
  notificationsForComment,
  notificationsForCreate,
  notificationsForDelete,
  notificationsForDigest,
  notificationsForGroup,
  notificationsForPaymentEdit,
  type GroupFacts,
} from './notify.js';

const group: GroupFacts = {
  groupId: 'g',
  groupName: 'Goa trip',
  uidOf: { 'm-a': 'u-asha', 'm-b': 'u-bilal', 'm-c': 'u-chitra', 'm-d': null },
  nameOf: { 'm-a': 'Asha', 'm-b': 'Bilal', 'm-c': 'Chitra', 'm-d': 'Dev' },
};

const lunch = {
  id: 'e1',
  type: 'expense' as const,
  description: 'Lunch',
  amountPaise: 90000,
  paidBy: 'm-b',
  splits: [
    { memberId: 'm-a', input: 1, owedPaise: 30000 },
    { memberId: 'm-b', input: 1, owedPaise: 30000 },
    { memberId: 'm-d', input: 1, owedPaise: 30000 },
  ],
};

describe('involvedUids', () => {
  it('is the payer and the split, claimed slots only', () => {
    expect(involvedUids(group, lunch).sort()).toEqual(['u-asha', 'u-bilal']);
  });
});

describe('notificationsForCreate', () => {
  it('tells everyone involved except whoever added it, with their share', () => {
    expect(notificationsForCreate(group, lunch, 'u-bilal')).toEqual([
      {
        uid: 'u-asha',
        kind: 'expenses',
        groupId: 'g',
        groupName: 'Goa trip',
        title: 'Goa trip',
        body: 'Bilal added Lunch · ₹900.00 · your share ₹300.00',
        url: '/group/g/expense/e1',
        tag: 'expense:e1',
      },
    ]);
  });

  it('never tells people the expense does not involve', () => {
    expect(notificationsForCreate(group, lunch, 'u-bilal').map((n) => n.uid)).not.toContain('u-chitra');
  });

  it('asks a guessed payer to confirm', () => {
    const [n] = notificationsForCreate(group, { ...lunch, unconfirmed: true }, 'u-asha');
    expect(n).toMatchObject({
      uid: 'u-bilal',
      kind: 'confirmations',
      body: 'Asha thinks you paid for Lunch (₹900.00) — please check and confirm',
    });
  });

  it('marks an unconfirmed expense for the others in it', () => {
    const notes = notificationsForCreate(group, { ...lunch, paidBy: 'm-c', unconfirmed: true }, 'u-bilal');
    expect(notes.find((n) => n.uid === 'u-asha')?.body).toBe(
      'Bilal added Lunch · ₹900.00 · your share ₹300.00 · not confirmed yet',
    );
    expect(notes.find((n) => n.uid === 'u-chitra')?.kind).toBe('confirmations');
  });

  it('words payments for the receiver and the payer', () => {
    const payment = { ...lunch, type: 'settlement' as const, paidBy: 'm-b', amountPaise: 10000, splits: [{ memberId: 'm-a', input: 10000, owedPaise: 10000 }] };
    expect(notificationsForCreate(group, payment, 'u-bilal').map((n) => [n.uid, n.kind, n.body])).toEqual([
      ['u-asha', 'payments', 'Bilal paid you ₹100.00'],
    ]);
    const recordedByReceiver = notificationsForCreate(group, payment, 'u-asha');
    expect(recordedByReceiver.map((n) => [n.uid, n.body])).toEqual([['u-bilal', 'Asha recorded receiving ₹100.00 from you']]);
    const byThird = notificationsForCreate(group, payment, 'u-chitra');
    expect(byThird.find((n) => n.uid === 'u-asha')?.body).toBe('Bilal paid you ₹100.00 (recorded by Chitra)');
  });

  it('asks the receiver to say an unconfirmed payment arrived', () => {
    const payment = { ...lunch, type: 'settlement' as const, paidBy: 'm-b', amountPaise: 10000, unconfirmed: true, splits: [{ memberId: 'm-a', input: 10000, owedPaise: 10000 }] };
    expect(notificationsForCreate(group, payment, 'u-bilal').map((n) => n.body)).toEqual([
      'Bilal says they paid you ₹100.00 — tap Got it once it has arrived',
    ]);
  });
});

describe('notificationsForPaymentEdit', () => {
  const edit = { id: 'p1', receiverId: 'm-a', wasPaise: 50000, amountPaise: 500000 };

  it('tells the receiver both amounts and asks them to confirm again', () => {
    expect(notificationsForPaymentEdit(group, edit, 'u-bilal').map((n) => [n.uid, n.kind, n.url, n.body])).toEqual([
      ['u-asha', 'payments', '/group/g/expense/p1', 'Bilal changed a payment to you from ₹500.00 to ₹5,000.00 — tap Got it once it has all arrived'],
    ]);
  });

  it('says nothing to a receiver who made the change, or an unclaimed one', () => {
    expect(notificationsForPaymentEdit(group, edit, 'u-asha')).toEqual([]);
    expect(notificationsForPaymentEdit(group, { ...edit, receiverId: 'm-d' }, 'u-bilal')).toEqual([]);
  });
});

describe('notificationsForDelete', () => {
  it('tells everyone involved except the deleter, and links to the Deleted page', () => {
    expect(notificationsForDelete(group, lunch, 'u-asha')).toEqual([
      {
        uid: 'u-bilal',
        kind: 'deletions',
        groupId: 'g',
        groupName: 'Goa trip',
        title: 'Goa trip',
        body: 'Asha deleted Lunch (₹900.00) — it no longer counts',
        url: '/group/g/deleted',
        tag: 'deleted:e1',
      },
    ]);
  });
});

describe('notificationsForComment', () => {
  it('reaches everyone involved plus earlier commenters, not the author', () => {
    const notes = notificationsForComment(group, lunch, { uid: 'u-asha', text: 'who paid the tip?' }, ['u-chitra', 'u-asha']);
    expect(notes.map((n) => n.uid).sort()).toEqual(['u-bilal', 'u-chitra']);
    expect(notes[0]).toMatchObject({
      kind: 'comments',
      title: 'Goa trip · Lunch',
      body: 'Asha: who paid the tip?',
      url: '/group/g/expense/e1',
      tag: 'comments:e1',
    });
  });

  it('trims long comments', () => {
    const [n] = notificationsForComment(group, lunch, { uid: 'u-asha', text: 'x'.repeat(300) }, []);
    expect(n?.body).toBe(`Asha: ${'x'.repeat(99)}…`);
  });
});

describe('notificationsForGroup', () => {
  it('tells every claimed member except whoever did it', () => {
    const notes = notificationsForGroup(group, 'closed', 'u-asha');
    expect(notes.map((n) => n.uid).sort()).toEqual(['u-bilal', 'u-chitra']);
    expect(notes[0]).toMatchObject({
      kind: 'groups',
      title: 'Goa trip',
      body: 'Asha closed the group — everyone is settled up. It is read-only now.',
      url: '/group/g',
      tag: 'group:g',
    });
  });

  it('tells everyone when the system does it', () => {
    const notes = notificationsForGroup(group, 'closing-soon', null);
    expect(notes.map((n) => n.uid).sort()).toEqual(['u-asha', 'u-bilal', 'u-chitra']);
    expect(notes[0]?.body).toContain('closes automatically tomorrow');
    expect(notificationsForGroup(group, 'auto-closed', null)[0]?.body).toContain('Closed automatically');
    expect(notificationsForGroup(group, 'reopened', 'u-bilal')[0]?.body).toBe(
      'Bilal reopened the group, so expenses can be added again.',
    );
  });

  it('gives groups that were never used their own reason', () => {
    const soon = notificationsForGroup(group, 'closing-soon-unused', null);
    expect(soon.map((n) => n.uid).sort()).toEqual(['u-asha', 'u-bilal', 'u-chitra']);
    expect(soon[0]?.body).toBe(
      'Nothing has been added in 30 days, so this group closes automatically tomorrow. Add an expense to keep it open.',
    );
    expect(notificationsForGroup(group, 'auto-closed-unused', null)[0]?.body).toBe(
      'Closed automatically — no expenses in 30 days. The creator can reopen it.',
    );
  });
});

describe('notificationsForDigest', () => {
  it('tells every joined member how the week went and where they stand', () => {
    const notes = notificationsForDigest(group, {
      expenseCount: 3,
      spentPaise: 450000,
      balances: { 'm-a': 100000, 'm-b': -100000, 'm-c': 0 },
    });
    expect(notes.map((n) => [n.uid, n.kind, n.body, n.url])).toEqual([
      ['u-asha', 'digest', '3 expenses added this week · ₹4,500.00 · you are owed ₹1,000.00', '/group/g'],
      ['u-bilal', 'digest', '3 expenses added this week · ₹4,500.00 · you owe ₹1,000.00', '/group/g'],
      ['u-chitra', 'digest', '3 expenses added this week · ₹4,500.00 · you are all square', '/group/g'],
    ]);
  });

  it('says nothing for a quiet week', () => {
    expect(notificationsForDigest(group, { expenseCount: 0, spentPaise: 0, balances: {} })).toEqual([]);
  });
});
