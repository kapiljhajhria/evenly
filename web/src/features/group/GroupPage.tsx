import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDirectDebts } from '../../hooks/useDebts.js';
import { useComments, useDeletedExpenses, useExpenses, useUnconfirmedExpenses } from '../../hooks/useExpenses.js';
import { isDeleted } from '@app/shared';
import { AppShell } from '../../components/Layout.js';
import { Button, Card, EmptyState, ErrorNote, FullPageSpinner } from '../../components/ui.js';
import { BalancePanel } from './BalancePanel.js';
import { BreakdownCard } from './BreakdownCard.js';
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
  const { group, loading, error } = useGroup(groupId);
  const online = useOnline();
  const { members, byId } = useMembers(groupId);
  const { debts, loading: debtsLoading } = useDirectDebts(groupId, group);
  const { expenses, hasMore, loadMore, error: expensesError } = useExpenses(groupId);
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
  const openSlots = members.filter((m) => m.uid === null).length;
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

  return (
    <AppShell
      title={
        isCreator && isActive ? <EditableGroupName groupId={groupId} name={group.name} /> : group.name
      }
      back="/"
      width="wide"
      action={
        <Link to={`/group/${groupId}/members`}>
          {/* Everyone in the group, joined or not — the old "Members (1 open)"
              showed only the unclaimed slots, which read as the member count. */}
          <Button variant="ghost" aria-label={`${members.length} members, ${openSlots} not joined yet`} className="px-3 sm:px-5">
            {/* A phone's top bar also carries the theme and account buttons:
                icon and count there, so the group's name keeps its room. */}
            <span className="flex items-center gap-1.5 sm:hidden" aria-hidden>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 21a6 6 0 0 0-12 0M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21a5 5 0 0 0-4-4.9M16 4.1a4 4 0 0 1 0 7.8" strokeLinecap="round" />
              </svg>
              <span className="tabular">{members.length}</span>
              {openSlots > 0 && <span className="tabular font-normal text-slate-400">+{openSlots}</span>}
            </span>
            <span className="hidden sm:inline">
              {members.length} {members.length === 1 ? 'member' : 'members'}
              {openSlots > 0 && <span className="font-normal text-slate-400"> · {openSlots} to join</span>}
            </span>
          </Button>
        </Link>
      }
    >
      {/* One column on a phone, in reading order. From lg up: balances and
          actions on the left, the running list on the right. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className="space-y-4">
          {group.status === 'deleted' ? (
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
              balances={group.balances ?? {}}
              members={exportMembers}
              simplifyDebts={group.simplifyDebts === true}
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
          )}

          <BalancePanel
            groupId={groupId}
            balances={group.balances ?? {}}
            debts={debts}
            simplify={group.simplifyDebts === true}
            members={members}
            myMemberId={myMemberId}
            canRename={isActive && myMemberId !== null}
          />

          {isActive && (
            <div className="grid grid-cols-2 gap-2">
              <Link to={`/group/${groupId}/add`}>
                <Button className="w-full">
                  <span aria-hidden className="text-lg leading-none">+</span> Add expense
                </Button>
              </Link>
              <Link to={`/group/${groupId}/settle`}><Button variant="secondary" className="w-full">Record payment</Button></Link>
            </div>
          )}

          {isActive && <OpenTabsStrip groupId={groupId} />}

          {isActive && group.lastExpenseAt && (
            <AllInCard groupId={groupId} members={members} myMemberId={myMemberId} canTick={myMemberId !== null} />
          )}

          {group.lastExpenseAt && <BreakdownCard
              groupId={groupId}
              balances={group.balances ?? {}}
              debts={debts}
              debtsLoading={debtsLoading}
              simplify={group.simplifyDebts === true}
              isCreator={isCreator}
              members={members}
              myMemberId={myMemberId}
            />}
        </div>

        <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {!dismissed && <WhatsNew groupId={groupId} items={activity} onDismiss={() => setDismissed(true)} />}

          {unconfirmed.length > 0 && (
            <div className="space-y-1.5 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200">
              <p className="text-sm font-semibold text-amber-900">
                {unconfirmed.length === 1 ? '1 entry needs' : `${unconfirmed.length} entries need`} confirming
              </p>
              <p className="text-xs text-pretty text-amber-800">
                They count in the balances above. For an expense, who paid or the split may be wrong — confirm it or
                comment so whoever added it can fix it. For a payment, the person it went to has not yet said it
                arrived.
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {unconfirmed.map((expense) => (
                  <li key={expense.id}>
                    <Link
                      to={`/group/${groupId}/expense/${expense.id}`}
                      className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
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

          {deleted.length > 0 && (
            <Link
              to={`/group/${groupId}/deleted`}
              className="flex items-center gap-2 rounded-2xl bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-red-100 hover:bg-red-100"
            >
              <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="flex-1">
                {deleted.length === 1 ? '1 entry was deleted' : `${deleted.length} entries were deleted`} — see what,
                and by whom
              </span>
              <span aria-hidden>›</span>
            </Link>
          )}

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

        <div className="space-y-4 lg:col-start-1 lg:row-start-2 lg:self-start">
          <Link
            to={`/group/${groupId}/tabs`}
            className="group/tabs flex items-center gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgb(60_40_10/0.04)] ring-1 ring-slate-200 transition hover:ring-slate-300 md:p-5"
          >
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-100 text-xl">
              🧾
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-display block text-lg font-semibold">Tabs</span>
              <span className="block text-sm text-slate-500">A running bill paid at checkout, logged bill by bill.</span>
            </span>
            <span aria-hidden className="text-slate-400 transition group-hover/tabs:translate-x-0.5">›</span>
          </Link>

          {group.lastExpenseAt && (
            <Link
              to={`/group/${groupId}/insights`}
              className="group/insights flex items-center gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgb(60_40_10/0.04)] ring-1 ring-slate-200 transition hover:ring-slate-300 md:p-5"
            >
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-100 text-xl">
                📊
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-display block text-lg font-semibold">Insights</span>
                <span className="block text-sm text-slate-500">Group total, and who spent what — by category and by day.</span>
              </span>
              <span aria-hidden className="text-slate-400 transition group-hover/insights:translate-x-0.5">›</span>
            </Link>
          )}

          <Card className="space-y-3">
            <div>
              <p className="font-display text-lg font-semibold">Export</p>
              <p className="text-sm text-slate-500">
                A PDF of balances, insights and every expense — receipts optional. The ZIP adds an Excel sheet.
              </p>
            </div>
            <ExportButton
              groupId={groupId}
              groupName={group.name}
              closed={!isActive}
              balances={group.balances ?? {}}
              members={exportMembers}
              simplifyDebts={group.simplifyDebts === true}
              mineOption={myMemberId !== null}
              withZip
              receiptsOption
            />
          </Card>

          {isCreator && group.status !== 'deleted' && <DeleteGroupCard groupId={groupId} groupName={group.name} />}
        </div>
      </div>
    </AppShell>
  );
}
