import { describe, expect, it } from 'vitest';
import type { OutgoingNotification } from './notify.js';
import { afterQuiet, isMuted, quietUntilMs, verdictFor, wants } from './quiet.js';

const IST = 'Asia/Kolkata';
const at = (iso: string) => Date.parse(iso);
const night = { from: '22:00', to: '08:00', timeZone: IST };

describe('wants', () => {
  it('defaults every kind to on', () => {
    expect(wants(undefined, 'comments')).toBe(true);
    expect(wants({}, 'comments')).toBe(true);
    expect(wants({ comments: false }, 'comments')).toBe(false);
    expect(wants({ comments: false }, 'expenses')).toBe(true);
  });
});

describe('quietUntilMs', () => {
  it('runs past midnight, by the clock where the person is', () => {
    // 03:00 in India: the nightly close notice.
    expect(quietUntilMs(night, at('2026-12-22T03:00:20+05:30'))).toBe(at('2026-12-22T08:00:00+05:30'));
    expect(quietUntilMs(night, at('2026-12-22T23:30:00+05:30'))).toBe(at('2026-12-23T08:00:00+05:30'));
    expect(quietUntilMs(night, at('2026-12-22T12:00:00+05:30'))).toBeNull();
  });

  it('starts on the minute and is over on the minute', () => {
    expect(quietUntilMs(night, at('2026-12-22T22:00:00+05:30'))).not.toBeNull();
    expect(quietUntilMs(night, at('2026-12-22T21:59:59+05:30'))).toBeNull();
    expect(quietUntilMs(night, at('2026-12-22T07:59:59+05:30'))).toBe(at('2026-12-22T08:00:00+05:30'));
    expect(quietUntilMs(night, at('2026-12-22T08:00:00+05:30'))).toBeNull();
  });

  it('works within one day, and at midnight', () => {
    const nap = { from: '13:00', to: '15:00', timeZone: IST };
    expect(quietUntilMs(nap, at('2026-12-22T14:00:00+05:30'))).toBe(at('2026-12-22T15:00:00+05:30'));
    expect(quietUntilMs(nap, at('2026-12-22T16:00:00+05:30'))).toBeNull();
    const toMidnight = { from: '21:00', to: '00:00', timeZone: IST };
    expect(quietUntilMs(toMidnight, at('2026-12-22T23:00:00+05:30'))).toBe(at('2026-12-23T00:00:00+05:30'));
    expect(quietUntilMs(toMidnight, at('2026-12-23T00:00:00+05:30'))).toBeNull();
  });

  it('is never quiet for settings that make no sense', () => {
    const now = at('2026-12-22T03:00:00+05:30');
    expect(quietUntilMs(null, now)).toBeNull();
    expect(quietUntilMs({ ...night, to: '22:00' }, now)).toBeNull();
    expect(quietUntilMs({ ...night, from: 'late' }, now)).toBeNull();
    expect(quietUntilMs({ ...night, timeZone: 'Mars/Olympus' }, now)).toBeNull();
  });
});

describe('verdictFor', () => {
  const note = { kind: 'expenses' as const, groupId: 'g' };
  const night3 = at('2026-12-22T03:00:00+05:30');
  const noon = at('2026-12-22T12:00:00+05:30');

  it('drops a muted group and nothing else', () => {
    expect(isMuted({ mutedGroups: ['g'] }, 'g')).toBe(true);
    expect(verdictFor({ mutedGroups: ['g'] }, note, noon)).toEqual({ send: false, holdUntilMs: null });
    expect(verdictFor({ mutedGroups: ['other'] }, note, noon)).toEqual({ send: true });
  });

  it('holds at night, but only what was wanted at all', () => {
    expect(verdictFor({ quiet: night }, note, night3)).toEqual({ send: false, holdUntilMs: at('2026-12-22T08:00:00+05:30') });
    expect(verdictFor({ quiet: night }, note, noon)).toEqual({ send: true });
    expect(verdictFor({ quiet: night, expenses: false }, note, night3)).toEqual({ send: false, holdUntilMs: null });
    expect(verdictFor({ quiet: night, mutedGroups: ['g'] }, note, night3)).toEqual({ send: false, holdUntilMs: null });
  });
});

describe('afterQuiet', () => {
  const note = (n: number, groupId = 'g', groupName = 'Goa trip'): OutgoingNotification => ({
    uid: 'u', kind: 'expenses', groupId, groupName, title: groupName, body: `#${n}`, url: `/group/${groupId}/expense/${n}`, tag: `expense:${n}`,
  });

  it('sends a few as they are', () => {
    const held = [note(1), note(2), note(3)];
    expect(afterQuiet('u', held)).toEqual(held);
  });

  it('turns a pile into one line', () => {
    expect(afterQuiet('u', [1, 2, 3, 4].map((n) => note(n)))).toEqual([
      { uid: 'u', kind: 'held', title: 'While it was quiet', body: '4 updates in Goa trip', url: '/group/g', tag: 'held' },
    ]);
    const mixed = [note(1), note(2), note(3, 'f', 'Flat 402'), note(4, 'o', 'Office lunch')];
    expect(afterQuiet('u', mixed)[0]).toMatchObject({ body: '4 updates in Goa trip and 2 other groups', url: '/' });
  });
});
