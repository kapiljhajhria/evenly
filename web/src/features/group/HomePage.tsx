import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { netFor } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useMyGroups } from '../../hooks/useMyGroups.js';
import { AppShell, ChevronIcon, DOCK_BUTTON, PlusIcon } from '../../components/Layout.js';
import { Button, EmptyState, ErrorNote, Heading, Money, rupees, Spinner } from '../../components/ui.js';
import { NewActivityPill } from '../activity/WhatsNew.js';
import { setAppBadge } from '../activity/badge.js';
import { useTween } from '../../lib/useTween.js';
import { AmountBar, Figure, TwoBars } from './GroupHero.js';
import { InstallCard } from '../install/InstallCard.js';
import { NotificationsNudge } from '../notifications/NotificationsNudge.js';

export function HomePage() {
  const { user } = useAuth();
  const { groups, loading, error } = useMyGroups(user?.uid);
  const online = useOnline();

  // Each group's pill reports its count; the total goes on the app icon
  // (installed app, where the platform supports badges — iOS 16.4+ included).
  const [newCounts, setNewCounts] = useState<Record<string, number>>({});
  const onCount = useCallback(
    (groupId: string, count: number) =>
      setNewCounts((current) => (current[groupId] === count ? current : { ...current, [groupId]: count })),
    [],
  );
  const totalNew = groups.reduce((sum, { group }) => sum + (newCounts[group.id] ?? 0), 0);
  useEffect(() => setAppBadge(totalNew), [totalNew]);

  const live = groups.filter(({ group }) => group.status !== 'deleted');
  const nets = live
    .filter(({ group }) => group.status === 'active')
    .map(({ group, memberId }) => netFor(group.balances ?? {}, memberId));
  const owedTotal = nets.filter((n) => n > 0).reduce((sum, n) => sum + n, 0);
  const oweTotal = nets.filter((n) => n < 0).reduce((sum, n) => sum - n, 0);
  const largest = Math.max(1, ...nets.map(Math.abs));

  return (
    <AppShell
      title="Your groups"
      width="wide"
      hero={live.length > 0 ? <Overall id={user?.uid ?? ''} owed={owedTotal} owe={oweTotal} /> : undefined}
      dock={
        groups.length > 0 && (
          <Link to="/new" className="w-full sm:max-w-72">
            <Button className={DOCK_BUTTON}>
              <PlusIcon /> New group
            </Button>
          </Link>
        )
      }
      action={
        <Link
            to="/settings"
            aria-label="Settings"
            className="grid size-11 place-items-center rounded-xl transition hover:bg-current/10"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </Link>
      }
    >
      <ErrorNote>{error?.message}</ErrorNote>

            <InstallCard />
      <NotificationsNudge />

      {/* Offline with nothing loaded, Firestore answers with an EMPTY result
          from its (in-memory) cache — which would read as "No groups yet". */}
      {!online && (loading || groups.length === 0) ? (
        <EmptyState
          title="You're offline"
          body="Your groups will appear as soon as you’re connected again."
        />
      ) : loading ? (
        <div className="flex justify-center py-10 text-slate-400"><Spinner className="size-6" /></div>
      ) : groups.length === 0 ? (
        <EmptyState
          title="No groups yet"
          body="Start one, add everyone's name, then share the invite link on WhatsApp."
          action={<Link to="/new"><Button>Create a group</Button></Link>}
        />
      ) : live.length === 0 ? null : (
        <section>
          <Heading className="pb-2.5">
            {live.length} {live.length === 1 ? 'group' : 'groups'}
          </Heading>
          <ul className="divide-y divide-slate-200 border-y border-slate-200 lg:grid lg:grid-cols-2 lg:gap-x-12">
            {live.map(({ group, memberId }, index) => {
              const net = netFor(group.balances ?? {}, memberId);
              const open = group.status === 'active' && net !== 0;
              return (
                <li key={group.id} className="lg:-mt-px lg:border-t lg:border-b-0 lg:border-slate-200">
                  <Link
                    to={`/group/${group.id}`}
                    className="group flex min-h-[88px] items-center gap-3.5 py-3 transition active:opacity-70"
                  >
                    <GapBars index={index} gap={open ? net / largest : 0} quiet={group.status !== 'active'} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-lg leading-snug font-semibold break-words group-hover:underline group-hover:underline-offset-4">
                        {group.name}
                      </span>
                      <span className="flex items-center gap-2 text-sm text-slate-500">
                        {group.status === 'closed' ? 'Closed' : net === 0 ? 'All settled up' : net > 0 ? 'You are owed' : 'You owe'}
                        {user && (
                          <NewActivityPill groupId={group.id} uid={user.uid} myMemberId={memberId} onCount={onCount} />
                        )}
                      </span>
                    </span>
                    {open ? (
                      <Money paise={Math.abs(net)} className={`text-xl font-bold ${net > 0 ? 'text-emerald-600' : 'text-red-600'}`} />
                    ) : (
                      group.status === 'active' && <span className="tabular text-xl font-bold">Even</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link to="/stats" className="group mt-4 flex min-h-16 items-center gap-3.5 rounded-xl bg-track px-4 py-3 lg:max-w-md">
            <span className="min-w-0 flex-1">
              <span className="block text-lg leading-snug font-semibold group-hover:underline group-hover:underline-offset-4">Your stats</span>
              <span className="block text-sm text-slate-600">What you spent, month by month, and where you’ve been</span>
            </span>
            <ChevronIcon />
          </Link>
        </section>
      )}

      {/* Deleted groups stay listed — clearly — until the creator removes
          them for good, so nobody wonders where a group went. */}
      {groups.some(({ group }) => group.status === 'deleted') && (
        <section className="space-y-2">
          <Heading className="pt-3">Deleted groups</Heading>
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {groups
              .filter(({ group }) => group.status === 'deleted')
              .map(({ group }) => (
                <li key={group.id}>
                  <Link to={`/group/${group.id}`} className="block py-3.5">
                    <span className="block truncate text-lg font-semibold text-slate-500 line-through">{group.name}</span>
                    <span className="block text-sm text-red-700">Deleted · read-only · can be restored</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}

          </AppShell>
  );
}

/** Every group together: what you are owed over what you owe, and the difference. */
function Overall({ id, owed, owe }: { id: string; owed: number; owe: number }) {
  const most = useTween(`home/${id}/most`, Math.max(owed, owe));
  const least = useTween(`home/${id}/least`, Math.min(owed, owe));
  const gap = useTween(`home/${id}/gap`, Math.abs(owed - owe));
  if (owed === owe) {
    return (
      <div className="max-w-2xl space-y-4">
        {owed > 0 && (
          <div className="space-y-[7px]">
            <AmountBar label="Owed to you" amount={rupees(owed)} />
            <AmountBar label="You owe" amount={rupees(owe)} />
          </div>
        )}
        <Figure figure="Even." note={owed > 0 ? 'overall, with payments still to make' : 'You are square with everyone'} />
      </div>
    );
  }
  const ahead = owed > owe;
  const smaller = Math.min(owed, owe);
  if (smaller === 0) {
    return (
      <div className="py-2">
        <Figure
          figure={rupees(most)}
          note={ahead ? 'owed to you, and you owe nothing' : 'you owe, and nobody owes you'}
        />
      </div>
    );
  }
  return (
    <div className="max-w-2xl">
      <TwoBars
        label={ahead ? 'Owed to you' : 'You owe'}
        amount={most}
        part={least}
        partClassName="bg-(--person-1)"
        figure={rupees(gap)}
        note={ahead ? `ahead, after the ${rupees(owe)} you owe` : `to pay, after the ${rupees(owed)} owed to you`}
      />
    </div>
  );
}

/** Two bars as uneven as the group is for you, against your largest balance; level when it is settled. */
function GapBars({ gap, quiet, index }: { gap: number; quiet: boolean; index: number }) {
  const short = `${100 - Math.min(1, Math.abs(gap)) * 82}%`;
  return (
    <span aria-hidden className={`block w-[58px] shrink-0 space-y-1 ${quiet ? 'opacity-40' : ''}`} style={{ '--i': index } as CSSProperties}>
      <span className="block h-[17px] rounded-[5px] bg-track">
        <span className="grow-x block h-full rounded-[5px] bg-slate-900" style={{ width: gap < 0 ? short : '100%' }} />
      </span>
      <span className="block h-[17px] rounded-[5px] bg-track">
        <span className="grow-x block h-full rounded-[5px] bg-(--person-0)" style={{ width: gap > 0 ? short : '100%' }} />
      </span>
    </span>
  );
}
