import { useEffect } from 'react';
import { Link } from 'react-router';
import { DEFAULT_CURRENCY, formatDateTimeOf, moneyIn } from '@app/shared';
import { Heading, Panel } from '../../components/ui.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import type { ActivityItem, ActivityKind } from './activity.js';
import { buildActivity } from './activity.js';
import { useActivitySince, useLastSeen } from './useActivity.js';

const SHOWN = 6;

const ICON: Record<ActivityKind, string> = {
  expense: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h3',
  payment: 'M4 8h14m0 0-3.5-3.5M18 8l-3.5 3.5M20 16H6m0 0 3.5-3.5M6 16l3.5 3.5',
  comment: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z',
  deleted: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};
const TONE: Record<ActivityKind, string> = {
  expense: 'bg-track text-slate-900',
  payment: 'bg-emerald-50 text-emerald-600',
  comment: 'bg-track text-slate-900',
  deleted: 'bg-red-50 text-red-600',
};

/** The group page's "New since your last visit" card. */
export function WhatsNew({
  groupId,
  items,
  onDismiss,
}: {
  groupId: string;
  items: ActivityItem[];
  onDismiss: () => void;
}) {
  const dateFormat = useDisplayDateFormat();
  if (items.length === 0) return null;
  const forMe = items.filter((item) => item.involvesMe).length;

  return (
    <Panel className="space-y-2 bg-white ring-slate-200">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Heading>New since your last visit</Heading>
          <p className="text-sm text-slate-500">
            {items.length} {items.length === 1 ? 'update' : 'updates'}
            {forMe > 0 && ` · ${forMe} involve${forMe === 1 ? 's' : ''} you`}
          </p>
        </div>
        <button type="button" onClick={onDismiss} className="-my-2 shrink-0 min-h-11 text-base font-semibold underline underline-offset-4">
          Got it
        </button>
      </div>
      <ul className="divide-y divide-slate-200">
        {items.slice(0, SHOWN).map((item) => (
          <li key={item.key}>
            <Link
              to={`/group/${groupId}/expense/${item.expenseId}`}
              className="flex min-h-[60px] items-center gap-3 py-2 active:opacity-70"
            >
              <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-xl ${TONE[item.kind]}`}>
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={ICON[item.kind]} />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-base leading-snug ${item.involvesMe ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                  {item.text}
                </span>
                <span className="block text-sm text-slate-500">{item.detail}</span>
                <span className="block text-sm text-slate-500">{formatDateTimeOf(new Date(item.atMs), dateFormat)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > SHOWN && <p className="text-sm text-slate-500">…and {items.length - SHOWN} more below.</p>}
    </Panel>
  );
}

/**
 * Home-page pill for one group: how many updates since you last opened it.
 * Reports its count upward so the home page can set the app-icon badge.
 */
export function NewActivityPill({
  groupId,
  uid,
  myMemberId,
  onCount,
}: {
  groupId: string;
  uid: string;
  myMemberId: string;
  onCount: (groupId: string, count: number) => void;
}) {
  const { seenMs } = useLastSeen(uid, groupId);
  const since = useActivitySince(groupId, seenMs);
  const items =
    seenMs === null
      ? []
      : buildActivity({ ...since, seenMs, uid, myMemberId, money: moneyIn(DEFAULT_CURRENCY), nameOfUid: () => '', nameOfMember: () => '' });
  const forMe = items.filter((item) => item.involvesMe).length;

  useEffect(() => onCount(groupId, items.length), [groupId, items.length, onCount]);

  if (items.length === 0) return null;
  return (
    <span
      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${
        forMe > 0 ? 'bg-amber-50 text-amber-900' : 'bg-track text-slate-700'
      }`}
      aria-label={`${items.length} new updates`}
    >
      {items.length} new
    </span>
  );
}
