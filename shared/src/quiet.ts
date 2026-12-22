import type { NotificationKind, OutgoingNotification } from './notify.js';

/**
 * What a person asked for about notifications, and what that means for one of
 * them right now. Pure, shared: Settings writes these, the functions obey them.
 */

/** Hours without notifications, by the clock where the person is. May run past midnight. */
export interface QuietHours {
  /** 'HH:MM', 24-hour. */
  from: string;
  to: string;
  /** IANA name, e.g. Asia/Kolkata: the server's clock is not the reader's. */
  timeZone: string;
}

/** `users/{uid}/settings/notifications`. Missing doc or field = on, nothing muted, no quiet hours. */
export type NotificationPrefs = Partial<Record<NotificationKind, boolean>> & {
  mutedGroups?: string[];
  quiet?: QuietHours | null;
};

export const DEFAULT_QUIET = { from: '22:00', to: '08:00' } as const;

export const wants = (prefs: NotificationPrefs | undefined, kind: NotificationKind): boolean => prefs?.[kind] !== false;

export const isMuted = (prefs: NotificationPrefs | undefined, groupId: string): boolean =>
  Array.isArray(prefs?.mutedGroups) && prefs.mutedGroups.includes(groupId);

const minutesOf = (clock: unknown): number | null => {
  const match = typeof clock === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

function clockIn(timeZone: string, nowMs: number): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(nowMs));
    const part = (type: string) => parts.find((p) => p.type === type)?.value;
    return minutesOf(`${part('hour')}:${part('minute')}`);
  } catch {
    // A time zone this server does not know. Better a notification at night than none ever.
    return null;
  }
}

const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

/** When the quiet hours going on now end; null when it is not quiet. */
export function quietUntilMs(quiet: QuietHours | null | undefined, nowMs: number): number | null {
  if (!quiet) return null;
  const from = minutesOf(quiet.from);
  const to = minutesOf(quiet.to);
  if (from === null || to === null || from === to) return null;
  const now = clockIn(quiet.timeZone, nowMs);
  if (now === null) return null;
  const inside = from < to ? now >= from && now < to : now >= from || now < to;
  if (!inside) return null;
  const left = (to - now + DAY_MINUTES) % DAY_MINUTES;
  return Math.floor(nowMs / MINUTE) * MINUTE + left * MINUTE;
}

export type Verdict = { send: true } | { send: false; holdUntilMs: number | null };

/** Send it, drop it (they turned it off), or hold it until their quiet hours end. */
export function verdictFor(
  prefs: NotificationPrefs | undefined,
  note: Pick<OutgoingNotification, 'kind' | 'groupId'>,
  nowMs: number,
): Verdict {
  if (!wants(prefs, note.kind) || isMuted(prefs, note.groupId)) return { send: false, holdUntilMs: null };
  const holdUntilMs = quietUntilMs(prefs?.quiet, nowMs);
  return holdUntilMs === null ? { send: true } : { send: false, holdUntilMs };
}

/** More than this at once is a pile, not news. */
const MOST_AT_ONCE = 3;

/** One person's held notifications as they go out: each on its own, or a single line when there are many. */
export function afterQuiet(
  uid: string,
    held: OutgoingNotification[],
): (Omit<OutgoingNotification, 'kind' | 'groupId' | 'groupName'> & { kind: string })[] {
  if (held.length <= MOST_AT_ONCE) return held;
  const groups = new Map(held.map((note) => [note.groupId, note.groupName]));
  const names = [...groups.values()];
  const where = names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} other groups`;
  const only = groups.size === 1 ? [...groups.keys()][0] : null;
  return [
    {
      uid,
      kind: 'held',
      title: 'While it was quiet',
      body: `${held.length} updates in ${where}`,
      url: only ? `/group/${only}` : '/',
      tag: 'held',
    },
  ];
}
