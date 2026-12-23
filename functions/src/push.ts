import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import type { Group, Member, NotificationPrefs, OutgoingNotification } from '@app/shared';
import { afterQuiet, groupCurrency, verdictFor, type GroupFacts } from '@app/shared';
import { db, groupRef, membersRef } from './common.js';

/**
 * Push delivery. Recipients and wording are decided in shared/src/notify.ts;
 * this only looks up each recipient's preferences and devices and sends.
 *
 * What arrives in someone's quiet hours waits in `_heldPushes` (uid, note,
 * sendAt) until they end; releaseHeldPushes then sends it. A later one with
 * the same tag takes the earlier one's place, as it would on the device.
 *
 * Devices live at users/{uid}/devices/{id} = { token, platform, updatedAt }.
 * A token FCM says is dead (app uninstalled, permission revoked) is deleted.
 *
 * Under the emulator there is no FCM, so instead of sending, each message is
 * recorded in `_pushLog` — the integration tests read that.
 */

const DEAD_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const emulated = () => process.env['FUNCTIONS_EMULATOR'] === 'true';

export async function groupFacts(groupId: string): Promise<GroupFacts | null> {
  const [groupSnap, membersSnap] = await Promise.all([groupRef(groupId).get(), membersRef(groupId).get()]);
  const group = groupSnap.data() as Group<Timestamp> | undefined;
  if (!group) return null;
  const uidOf: GroupFacts['uidOf'] = {};
  const nameOf: GroupFacts['nameOf'] = {};
  for (const doc of membersSnap.docs) {
    const member = doc.data() as Member<Timestamp>;
    uidOf[doc.id] = member.uid ?? null;
    nameOf[doc.id] = member.name;
  }
  return { groupId, groupName: group.name, currency: groupCurrency(group), uidOf, nameOf };
}

/** The most recently used ones; nobody carries more, and FCM takes 500 at a time. */
const MAX_DEVICES = 20;

async function devicesOf(uid: string): Promise<{ id: string; token: string }[]> {
  const snap = await db.collection('users').doc(uid).collection('devices').orderBy('updatedAt', 'desc').limit(MAX_DEVICES).get();
  return snap.docs
    .map((doc) => ({ id: doc.id, token: doc.data()['token'] as unknown }))
    .filter((d): d is { id: string; token: string } => typeof d.token === 'string' && d.token !== '');
}

/** Send one notification to every device of one person. Returns how many devices it went to. */
async function sendToUser(note: Omit<OutgoingNotification, 'kind' | 'groupId' | 'groupName'> & { kind: string }): Promise<number> {
  const devices = await devicesOf(note.uid);
  if (devices.length === 0) return 0;

  if (emulated()) {
    await db.collection('_pushLog').add({ ...note, devices: devices.length, at: FieldValue.serverTimestamp() });
    return devices.length;
  }

  const response = await getMessaging().sendEachForMulticast({
    tokens: devices.map((d) => d.token),
    webpush: {
      // Data only: the service worker builds the notification itself, the
      // same way on every platform. TTL: a day-old "Bilal added Lunch" is
      // still worth seeing; a week-old one is not.
      headers: { Urgency: 'high', TTL: String(24 * 60 * 60) },
      data: { title: note.title, body: note.body, url: note.url, tag: note.tag },
    },
  });

  const dead = response.responses
    .map((r, i) => (!r.success && r.error && DEAD_TOKEN.has(r.error.code) ? devices[i] : null))
    .filter((d): d is { id: string; token: string } => d !== null);
  await Promise.all(dead.map((d) => db.collection('users').doc(note.uid).collection('devices').doc(d.id).delete()));
  if (response.failureCount > dead.length) {
    logger.warn('some pushes failed', { uid: note.uid, failures: response.failureCount, dead: dead.length });
  }
  return response.successCount;
}

const heldPushes = () => db.collection('_heldPushes');

async function prefsOf(uid: string): Promise<NotificationPrefs | undefined> {
  const snap = await db.collection('users').doc(uid).collection('settings').doc('notifications').get();
  return snap.data() as NotificationPrefs | undefined;
}

/** Deliver a batch, honouring each person's settings. Never throws. */
export async function deliver(notes: OutgoingNotification[], { released = false } = {}): Promise<void> {
  if (notes.length === 0) return;
  try {
    const now = Date.now();
    const uids = [...new Set(notes.map((n) => n.uid))];
    await Promise.all(
      uids.map(async (uid) => {
        const prefs = await prefsOf(uid);
        const ready: OutgoingNotification[] = [];
        for (const note of notes.filter((n) => n.uid === uid)) {
          const verdict = verdictFor(prefs, note, now);
          if (verdict.send) ready.push(note);
          else if (verdict.holdUntilMs !== null) {
            await heldPushes()
              .doc(encodeURIComponent(`${uid} ${note.tag}`))
              .set({ uid, note, sendAt: Timestamp.fromMillis(verdict.holdUntilMs) });
          }
        }
        await Promise.all((released ? afterQuiet(uid, ready) : ready).map((note) => sendToUser(note)));
      }),
    );
  } catch (error) {
    // A notification is never worth failing the write that caused it.
    logger.warn('push delivery failed', { error });
  }
}

const RELEASE_BATCH = 400;

/**
 * Send what was held and is now due. Taken off the list first: if this dies
 * halfway, someone misses a notification rather than getting it every quarter
 * of an hour. `deliver` looks at the settings again, so a group muted
 * overnight stays quiet, and longer quiet hours hold it further.
 */
export async function releaseHeld(nowMs: number): Promise<number> {
  let released = 0;
  for (;;) {
    const due = await heldPushes().where('sendAt', '<=', Timestamp.fromMillis(nowMs)).orderBy('sendAt').limit(RELEASE_BATCH).get();
    if (due.empty) return released;
    const batch = db.batch();
    for (const doc of due.docs) batch.delete(doc.ref);
    await batch.commit();
    await deliver(due.docs.map((doc) => doc.data()['note'] as OutgoingNotification), { released: true });
    released += due.size;
    if (due.size < RELEASE_BATCH) return released;
  }
}

/** For the "send me a test notification" button. Ignores preferences. */
export const sendTest = (uid: string): Promise<number> =>
  sendToUser({
    uid,
    kind: 'test',
    title: 'Evenly',
    body: 'Notifications are working on this device. 🎉',
    url: '/settings',
    tag: 'test',
  });
