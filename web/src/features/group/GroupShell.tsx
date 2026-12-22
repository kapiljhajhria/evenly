import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import type { BalanceMap, Group, PairDebt, WithId } from '@app/shared';
import type { Timestamp } from 'firebase/firestore';
import { netFor } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useGroup, useMembers, type MembersState } from '../../hooks/useGroup.js';
import { useDirectDebts } from '../../hooks/useDebts.js';
import { useExpenses, type ExpensesState } from '../../hooks/useExpenses.js';
import { sectionOf, type Section } from '../../lib/transitions.js';
import { AppShell, DOCK_BUTTON, PlusIcon } from '../../components/Layout.js';
import { Button, EmptyState, ErrorNote, FullPageSpinner } from '../../components/ui.js';
import { EditableGroupName } from './EditableGroupName.js';
import { GroupHero } from './GroupHero.js';
import { GroupNav, MembersLink } from './GroupNav.js';
import { memberSides, type MemberSides } from './totals.js';

export interface GroupContext {
  groupId: string;
  group: WithId<Group<Timestamp>>;
  section: Section;
  members: MembersState['members'];
  byId: MembersState['byId'];
  myMemberId: string | null;
  debts: PairDebt[];
  debtsLoading: boolean;
  /** The recent page of the running list. */
  feed: ExpensesState;
}

/** The open group, for the page inside the frame. */
export const useGroupContext = () => useOutletContext<GroupContext>();

/**
 * The frame around a group's five parts: its name, where you stand, the row of
 * tabs and the two main actions. It stays put while the part inside changes,
 * so switching never moves the tabs out from under your finger or pointer.
 */
export function GroupShell() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const online = useOnline();
  const location = useLocation();
  const section = sectionOf(location)?.section ?? 'expenses';
  const { group, loading, error } = useGroup(groupId);
  const { members, byId } = useMembers(groupId);
  const { debts, loading: debtsLoading } = useDirectDebts(groupId, group);
  const feed = useExpenses(groupId);

  const myMemberId = members.find((m) => m.uid === user?.uid)?.id ?? null;
  const balances = group?.balances ?? NO_BALANCES;
  // Only when the whole list is loaded; a long group shows its balance alone.
  const complete = !feed.loading && !feed.hasMore;
  const sides = myMemberId && complete ? memberSides(feed.expenses, myMemberId, netFor(balances, myMemberId)) : null;
  const position = useSteady({ balances, debts, sides }, sides !== null || !complete, groupId);

  // Scrolled down one part, the next starts just under the tabs, not at the
  // top of the page and not halfway down itself.
  const previous = useRef(section);
  useLayoutEffect(() => {
    if (previous.current === section) return;
    previous.current = section;
    const main = document.querySelector('main');
    const nav = document.querySelector<HTMLElement>('.vt-nav');
    const head = document.querySelector<HTMLElement>('.vt-head');
    if (!main || !nav || !head) return;
    const start = main.offsetTop - nav.offsetHeight - head.offsetHeight;
    if (window.scrollY > start) window.scrollTo(0, start);
  }, [section]);

  // Offline and not loaded: the doc reads as missing, which would otherwise
  // say "This group is not available to you".
  if (!online && (loading || !group)) {
    return (
      <AppShell title="Group" back="/">
        <EmptyState title="You’re offline" body="This group will load as soon as you’re connected again." />
      </AppShell>
    );
  }
  if (loading) return <FullPageSpinner />;
  if (error || !group || !groupId) {
    return (
      <AppShell title="Group" back="/">
        <ErrorNote>{error?.message ?? 'This group is not available to you.'}</ErrorNote>
      </AppShell>
    );
  }

  const isActive = group.status === 'active';
  const hasExpenses = Boolean(group.lastExpenseAt);
  const context: GroupContext = { groupId, group, section, members, byId, myMemberId, debts, debtsLoading, feed };

  return (
    <AppShell
      title={
        group.createdBy === user?.uid && isActive ? <EditableGroupName groupId={groupId} name={group.name} /> : group.name
      }
      back="/"
      width="wide"
      members={members}
      me={myMemberId}
      action={<MembersLink groupId={groupId} members={members} />}
      // A laptop has room to keep it on every part, which also keeps the tabs
      // in one place. On a phone the other parts need the height.
      heroOn={section === 'expenses' ? 'always' : 'laptop'}
      hero={
        myMemberId && hasExpenses ? (
          <GroupHero
            groupId={groupId}
            balances={position.balances}
            debts={position.debts}
            simplify={group.simplifyDebts === true}
            members={members}
            me={myMemberId}
            sides={position.sides}
          />
        ) : undefined
      }
      nav={<GroupNav groupId={groupId} current={section} hasExpenses={hasExpenses} />}
      dock={
        isActive && (
          <>
            <Link to={`/group/${groupId}/add`} className="flex-[1.5] lg:max-w-72">
              <Button className={`vt-action ${DOCK_BUTTON}`}>
                <PlusIcon /> Add expense
              </Button>
            </Link>
            <Link to={`/group/${groupId}/settle`} className="flex-1 lg:max-w-52">
              <Button variant="secondary" className={DOCK_BUTTON}>Settle up</Button>
            </Link>
          </>
        )
      }
    >
      <Outlet context={context} />
    </AppShell>
  );
}

const NO_BALANCES: BalanceMap = {};
/** How long to wait for the server's balance to catch up with an entry just saved. */
const CATCH_UP_MS = 5000;

type Position = { balances: BalanceMap; debts: PairDebt[]; sides: MemberSides | null };

/**
 * A new entry is in the list a moment before the server has moved the balance.
 * Until the two agree, keep showing the last picture where they did, so the
 * bars go from the old position to the new one without falling apart between.
 */
function useSteady(now: Position, settled: boolean, groupId: string | undefined): Position {
  const last = useRef<{ groupId: string | undefined; position: Position } | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (settled) {
      last.current = { groupId, position: now };
      setGaveUp(false);
      return;
    }
    const timer = setTimeout(() => setGaveUp(true), CATCH_UP_MS);
    return () => clearTimeout(timer);
  }, [settled, groupId, now.balances, now.debts]);
  const held = last.current;
  return settled || gaveUp || held?.groupId !== groupId ? now : held!.position;
}
