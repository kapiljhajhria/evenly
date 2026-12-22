import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDirectDebts } from '../../hooks/useDebts.js';
import { useComments, useDeletedExpenses, useExpenses, useUnconfirmedExpenses } from '../../hooks/useExpenses.js';
import { isDeleted, netFor } from '@app/shared';
import { AppShell, ChevronIcon, DOCK_BUTTON, PlusIcon } from '../../components/Layout.js';
import { Button, EmptyState, ErrorNote, FullPageSpinner, Heading } from '../../components/ui.js';
import { BalancesView } from './BalancesView.js';
import { GroupHero } from './GroupHero.js';
import { GroupNav, MembersLink } from './GroupNav.js';
import { memberSides } from './totals.js';
import { AllInCard } from './AllInCard.js';
import { EditableGroupName } from './EditableGroupName.js';
import { ExpenseList } from '../expense/ExpenseList.js';
import { ExportButton } from '../export/ExportButton.js';
import { DeleteGroupCard, DeletedGroupPanel } from './DeleteGroupCard.js';
import { ClosedCard, SettledCard, UnusedGroupNote } from './CloseGroupCard.js';
import { buildActivity } from '../activity/activity.js';
import { useActivitySince, useLastSeen } from '../activity/useActivity.js';
import { WhatsNew } from '../activity/WhatsNew.js';
import { OpenTabsStrip } from '../tab/OpenTabsStrip.js';

export function GroupPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const { group, loading, error } = useGroup(groupId);
  const online = useOnline();
  const { members, byId } = useMembers(groupId);
  const { debts, loading: debtsLoading } = useDirectDebts(groupId, group);
  const { expenses, loading: expensesLoading, hasMore, loadMore, error: expensesError } = useExpenses(groupId);
  const comments = useComments(groupId);
  const unconfirmed = useUnconfirmedExpenses(groupId);
  const deleted = useDeletedExpenses(groupId);

  // "What's new": freeze the previous visit's time for this page view, then
  // mark the group seen — on arrival, on leaving, and when the app is
  // backgrounded — so the home page stops counting what you have looked at.
  const { seenMs, markSeen } = useLastSeen(user?.uid, groupId);
  const [since, setSince] = useState<{ groupId: string; ms: number } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  // Which group's visit has actually begun (its previous time captured).
  // Leaving only counts as "seen" after that: a cleanup that runs before it —
  // React's dev double-mount, or a remount mid-load — would otherwise stamp
  // "seen now" first and then read it back as the last visit, hiding
  // everything new.
  const visitRef = useRef<string | null>(null);
  useEffect(() => {
    if (seenMs !== null && groupId && since?.groupId !== groupId) {
      setSince({ groupId, ms: seenMs });
      setDismissed(false);
      visitRef.current = groupId;
      markSeen();
    }
  }, [seenMs, groupId, since?.groupId, markSeen]);
  useEffect(() => {
    const leave = () => {
      if (groupId && visitRef.current === groupId) markSeen();
    };
    const onHide = () => document.visibilityState === 'hidden' && leave();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      leave();
    };
  }, [markSeen, groupId]);
  const activitySince = useActivitySince(groupId, since && since.groupId === groupId ? since.ms : null);

  // Offline and not loaded: the doc reads as missing, which would otherwise
  // say "This group is not available to you".
  if (!online && (loading || !group)) {
    return (
      <AppShell title="Group" back="/">
        <EmptyState title="You're offline" body="This group will load as soon as you're connected again." />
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

  const myMemberId = members.find((m) => m.uid === user?.uid)?.id ?? null;
  const isCreator = group.createdBy === user?.uid;
  const isActive = group.status === 'active';
  
  const exportMembers = members.map((m) => ({ id: m.id, name: m.name, uid: m.uid }));
  const activity =
    since && user
      ? buildActivity({
          ...activitySince,
          known: expenses,
          seenMs: since.ms,
          uid: user.uid,
          myMemberId,
          nameOfUid: (uid) => members.find((m) => m.uid === uid)?.name ?? 'Someone',
          nameOfMember: (id) => byId[id]?.name ?? 'someone',
        })
      : [];

  const view = params.get('view');
  const current = view === 'balances' || view === 'export' ? view : 'expenses';
  const hasExpenses = Boolean(group.lastExpenseAt);
  const balances = group.balances ?? {};
  const simplify = group.simplifyDebts === true;
  // Only when the whole list is loaded; a long group shows its balance alone.
  const sides =
    myMemberId && !expensesLoading && !hasMore ? memberSides(expenses, myMemberId, netFor(balances, myMemberId)) : null;

  const statusCard =
    group.status === 'deleted' ? (
      <DeletedGroupPanel
        groupId={groupId}
        groupName={group.name}
        isCreator={isCreator}
        deletedByName={
          group.deletedBy === user?.uid
            ? 'you'
            : (members.find((m) => m.uid === group.deletedBy)?.name ?? 'the group creator')
        }
        deletedAtMs={group.deletedAt?.toMillis() ?? null}
        balances={balances}
        members={exportMembers}
        simplifyDebts={simplify}
      />
    ) : group.status === 'closed' ? (
      <ClosedCard
        groupId={groupId}
        isCreator={isCreator}
        closedByName={
          group.closedBy
            ? group.closedBy === user?.uid
              ? 'you'
              : (members.find((m) => m.uid === group.closedBy)?.name ?? 'the group creator')
            : null
        }
        closedAtMs={group.closedAt?.toMillis() ?? null}
        unused={!group.lastExpenseAt}
      />
    ) : !group.lastExpenseAt ? (
      <UnusedGroupNote
        createdAtMs={group.createdAt?.toMillis() ?? null}
        reopenedAtMs={group.reopenedAt?.toMillis() ?? null}
      />
    ) : (
      group.balancesZero && (
        <SettledCard
          groupId={groupId}
          isCreator={isCreator}
          zeroSinceMs={group.zeroSince?.toMillis() ?? null}
          lastExpenseAtMs={group.lastExpenseAt?.toMillis() ?? null}
          unconfirmedCount={unconfirmed.length}
        />
      )
    );

  return (
    <AppShell
      title={
        isCreator && isActive ? <EditableGroupName groupId={groupId} name={group.name} /> : group.name
      }
      back="/"
      width="wide"
      members={members}
      me={myMemberId}
      action={<MembersLink groupId={groupId} members={members} />}
      hero={
        current === 'expenses' && myMemberId && hasExpenses ? (
          <GroupHero
            groupId={groupId}
            balances={balances}
            debts={debts}
            simplify={simplify}
            members={members}
            me={myMemberId}
            sides={sides}
          />
        ) : undefined
      }
      nav={<GroupNav groupId={groupId} current={current} hasExpenses={hasExpenses} />}
      dock={
        isActive && (
          <>
            <Link to={`/group/${groupId}/add`} className="flex-[1.5] lg:max-w-72">
              <Button className={DOCK_BUTTON}>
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
      {current === 'balances' ? (
        <div className="max-w-2xl">
          <BalancesView
            groupId={groupId}
            balances={balances}
            debts={debts}
            debtsLoading={debtsLoading}
            simplify={simplify}
            isCreator={isCreator}
            members={members}
            myMemberId={myMemberId}
            canAct={isActive && myMemberId !== null}
          />
        </div>
      ) : current === 'export' ? (
        <div className="max-w-2xl space-y-6">
          <section className="space-y-4">
            <div className="space-y-1">
              <Heading>Export</Heading>
              <p className="text-sm text-pretty text-slate-500">
                A PDF of balances, insights and every expense — receipts optional. The ZIP adds an Excel sheet.
              </p>
            </div>
            <ExportButton
              groupId={groupId}
              groupName={group.name}
              closed={!isActive}
              balances={balances}
              members={exportMembers}
              simplifyDebts={simplify}
              mineOption={myMemberId !== null}
              withZip
              receiptsOption
            />
          </section>
          {isCreator && group.status !== 'deleted' && <DeleteGroupCard groupId={groupId} groupName={group.name} />}
        </div>
      ) : (
        // One column on a phone, the list first. From lg up, what the group
        // still has to do sits beside it.
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-12">
          <div className="min-w-0 space-y-4">
            {statusCard}

            {isActive && <OpenTabsStrip groupId={groupId} />}

            {!dismissed && <WhatsNew groupId={groupId} items={activity} onDismiss={() => setDismissed(true)} />}

            {unconfirmed.length > 0 && (
              <div className="space-y-2 rounded-xl bg-amber-50 px-3.5 py-3 text-amber-900">
                <p className="text-sm text-pretty">
                  <strong className="font-bold">
                    {unconfirmed.length === 1 ? '1 entry needs' : `${unconfirmed.length} entries need`} confirming.
                  </strong>{' '}
                  They count in the balances. For an expense, who paid or the split may be wrong. For a payment, the
                  person it went to has not yet said it arrived.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {unconfirmed.map((expense) => (
                    <li key={expense.id}>
                      <Link
                        to={`/group/${groupId}/expense/${expense.id}`}
                        className="inline-flex min-h-11 items-center rounded-btn px-3 text-sm font-bold ring-1 ring-current/40 ring-inset hover:ring-current"
                      >
                        {expense.type === 'settlement'
                          ? `${byId[expense.paidBy]?.name ?? 'Someone'} → ${byId[expense.splits[0]?.memberId ?? '']?.name ?? 'someone'}`
                          : expense.description}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <ErrorNote>{expensesError?.message}</ErrorNote>

            <ExpenseList
              groupId={groupId}
              // Deleted entries live on the Deleted page, not in the running list.
              expenses={expenses.filter((expense) => !isDeleted(expense))}
              membersById={byId}
              myMemberId={myMemberId}
              uid={user?.uid}
              groupCreatedBy={group.createdBy}
              groupActive={isActive}
              hasMore={hasMore}
              onLoadMore={loadMore}
              comments={comments}
            />
          </div>

          <aside className="space-y-4">
            {isActive && group.lastExpenseAt && (
              <AllInCard groupId={groupId} members={members} myMemberId={myMemberId} canTick={myMemberId !== null} />
            )}
            {deleted.length > 0 && (
              <Link
                to={`/group/${groupId}/deleted`}
                className="flex min-h-12 items-center justify-between gap-2 border-t border-slate-200 text-base text-slate-500 hover:text-slate-900"
              >
                {deleted.length === 1 ? '1 entry was deleted' : `${deleted.length} entries were deleted`}
                <ChevronIcon />
              </Link>
            )}
          </aside>
        </div>
      )}
    </AppShell>
  );
}
