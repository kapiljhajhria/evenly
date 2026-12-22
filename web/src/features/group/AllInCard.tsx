import { useState } from 'react';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';
import { Avatar, Card, ErrorNote, Heading, Switch } from '../../components/ui.js';
import { setAllIn } from './api.js';

type Members = WithId<Member<Timestamp>>[];

/** Who has ticked "all my expenses are in", out of everyone who has joined. */
export function allInSummary(members: Members): { confirmed: Members; joined: Members; everyone: boolean } {
  const joined = members.filter((m) => m.uid !== null);
  const confirmed = joined.filter((m) => Boolean(m.allInAt));
  return { confirmed, joined, everyone: joined.length > 0 && confirmed.length === joined.length };
}

/**
 * The thing people actually argue about at settle-up time is not the maths
 * but "wait, did you add the taxi?". So each person ticks this once all their
 * bills are in; Settle up shows how many have. Adding another expense clears
 * your own tick (onExpenseWrite does that), so it can never go stale.
 */
export function AllInCard({
  groupId,
  members,
  myMemberId,
  canTick,
}: {
  groupId: string;
  members: Members;
  myMemberId: string | null;
  /** Active group and a claimed slot. */
  canTick: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = members.find((m) => m.id === myMemberId) ?? null;
  const { confirmed, joined, everyone } = allInSummary(members);

  const toggle = async (next: boolean) => {
    if (!me) return;
    setBusy(true);
    setError(null);
    try {
      await setAllIn(groupId, me.id, next);
    } catch (err) {
      setError((err as Error).message || 'Could not save that.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3">
      <div className="space-y-1">
        <Heading aside={`${confirmed.length} of ${joined.length}`}>Everyone’s expenses in?</Heading>
        <p className="text-sm text-pretty text-slate-500">
          {everyone
            ? 'Everyone has confirmed their expenses are in.'
            : 'Before anyone pays, each person ticks this once all their bills are added. Adding another expense clears your tick.'}
        </p>
      </div>

      <ul className="grid grid-cols-5 gap-y-3 pt-1">
        {members.map((m) => {
          const on = Boolean(m.allInAt);
          const name = m.id === myMemberId ? 'You' : m.name;
          return (
            <li key={m.id} className="flex min-w-0 flex-col items-center gap-1 px-0.5 text-center text-xs">
              <span className="relative">
                <Avatar id={m.id} name={m.name} photoURL={m.photoURL} className={`size-10 transition-opacity ${on ? '' : 'opacity-45'}`} />
                {on && (
                  <span className="pop-in absolute -right-1.5 -bottom-1 grid size-5 place-items-center rounded-full bg-emerald-600 text-on-tone shadow-[0_0_0_2px_var(--color-paper)]">
                    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                )}
              </span>
              <span className="w-full truncate">{name}</span>
              <span className={m.uid === null ? 'text-slate-500' : 'sr-only'}>
                {m.uid === null ? 'not joined' : on ? 'all in' : 'not yet'}
              </span>
            </li>
          );
        })}
      </ul>

      {me && canTick && (
        <label className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 ${busy ? 'opacity-60' : ''}`}>
          <span className="text-base font-semibold">I’ve added all my expenses</span>
          <Switch
            checked={Boolean(me.allInAt)}
            disabled={busy}
            onChange={(next) => void toggle(next)}
            label="I’ve added all my expenses"
          />
        </label>
      )}
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
