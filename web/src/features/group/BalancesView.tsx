import { useMemo, useState } from 'react';
import type { Timestamp } from 'firebase/firestore';
import { Link } from 'react-router';
import type { BalanceMap, Member, PairDebt, WithId } from '@app/shared';
import {
  explainSettlement, MAX_EXPLAINED_SHORTCUTS, memberTotals, netFor, paymentPlan, sharePercent,
} from '@app/shared';
import { useAllExpenses } from '../../hooks/useExpenses.js';
import { ChevronIcon } from '../../components/Layout.js';
import { Avatar, ErrorNote, Heading, Money, Segmented, Spinner, Switch } from '../../components/ui.js';
import { InlineEdit } from '../../components/InlineEdit.js';
import { usePersonStyle } from '../../components/people.js';
import { renameMember, setSimplifyDebts } from './api.js';
import { MAX_SLOT_NAME } from './constants.js';
import { shortcutSentence } from './settleWords.js';
import { useMoney } from '../../lib/money.js';

type Members = WithId<Member<Timestamp>>[];

interface BalancesProps {
  groupId: string;
  balances: BalanceMap;
  /** Who owes whom directly. */
  debts: PairDebt[];
  debtsLoading: boolean;
  /** The group's "fewest payments" setting. */
  simplify: boolean;
  /** Only the creator may change that setting. */
  isCreator: boolean;
  members: Members;
  myMemberId: string | null;
  /** Open group + a claimed slot: only then may you record payments or rename yourself. */
  canAct: boolean;
}

/**
 * Who owes whom comes straight off the group doc. What each person paid needs
 * every expense, so that listener only opens with its own half of the view.
 */
export function BalancesView(props: BalancesProps) {
  const [view, setView] = useState<'owes' | 'paid'>('owes');
  return (
    <div className="space-y-5">
      <Segmented
        label="Balances"
        value={view}
        options={[
          ['owes', 'Who owes whom'],
          ['paid', 'Who paid what'],
        ]}
        onChange={setView}
      />
      {view === 'owes' ? <Owes {...props} /> : <Paid {...props} />}
    </div>
  );
}

const Loading = () => (
  <div className="flex justify-center py-6 text-slate-400">
    <Spinner />
  </div>
);

function Owes({ groupId, balances, debts, debtsLoading, simplify, isCreator, members, myMemberId, canAct }: BalancesProps) {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? 'Someone';
  const mineFirst = (list: PairDebt[]) => {
    const mine = (t: PairDebt) => Number(t.from === myMemberId || t.to === myMemberId);
    return [...list].sort((a, b) => mine(b) - mine(a) || b.amountPaise - a.amountPaise);
  };
  if (debtsLoading) return <Loading />;
  const plan = mineFirst(paymentPlan({ balances, debts, simplify }));

  return (
    <div className="space-y-5">
      <section>
        <Heading className="pb-2">
          {plan.length === 0
            ? 'Nobody owes anybody'
            : `${plan.length} ${plan.length === 1 ? 'payment clears' : 'payments clear'} everyone`}
        </Heading>
        <Debts groupId={groupId} debts={plan} name={name} myMemberId={myMemberId} canAct={canAct} />
      </section>

      {simplify && plan.length > 0 && (
        <>
          <WhyThese debts={debts} plan={plan} nameOf={(id) => (id === myMemberId ? 'You' : name(id))} myMemberId={myMemberId} />
          <details className="group/direct border-t border-slate-200">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
              Who owes whom directly
              <ChevronIcon className="size-5 shrink-0 text-slate-400 transition group-open/direct:rotate-90" />
            </summary>
            <p className="pb-3 text-sm text-pretty text-slate-500">Each person’s debts from who paid for what, before any payment is combined.</p>
            <Debts groupId={groupId} debts={mineFirst(debts)} name={name} myMemberId={myMemberId} canAct={false} />
          </details>
        </>
      )}

      {isCreator && <SimplifySetting groupId={groupId} simplify={simplify} />}
    </div>
  );
}

function Debts({
  groupId, debts, name, myMemberId, canAct,
}: {
  groupId: string;
  debts: PairDebt[];
  name: (id: string) => string;
  myMemberId: string | null;
  canAct: boolean;
}) {
  return (
    <ul>
      {debts.map((debt) => {
        const iOwe = debt.from === myMemberId;
        const mine = iOwe || debt.to === myMemberId;
        return (
          <li key={`${debt.from}-${debt.to}`} className="flex min-h-[58px] flex-wrap items-center gap-2.5 border-t border-slate-200 py-1">
            <Avatar id={debt.from} name={name(debt.from)} className="size-9" />
            <span className="min-w-16 flex-1 text-base leading-tight font-semibold break-words">
              {iOwe ? 'You owe' : `${name(debt.from)} owes`} {debt.to === myMemberId ? 'you' : name(debt.to)}
            </span>
            <Money
              paise={debt.amountPaise}
              className={`text-lg font-bold ${iOwe ? 'text-red-600' : debt.to === myMemberId ? 'text-emerald-600' : ''}`}
            />
            {canAct && mine && (
              <Link
                to={`/group/${groupId}/settle`}
                className="ml-auto grid min-h-11 min-w-16 place-items-center rounded-btn bg-btn2 px-2 text-sm font-bold text-on-btn2 ring-1 ring-slate-200 ring-inset hover:ring-slate-400"
              >
                Settle
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** With "fewest payments" on: which middle steps were skipped, when that is short enough to follow. */
function WhyThese({
  debts, plan, nameOf, myMemberId,
}: {
  debts: PairDebt[];
  plan: PairDebt[];
  nameOf: (id: string) => string;
  myMemberId: string | null;
}) {
  const money = useMoney();
  const explained = explainSettlement(debts, plan);
  const shortcuts = explained?.shortcuts ?? [];
  return (
    <div className="space-y-1.5 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-pretty text-amber-900">
      <p className="font-bold">Fewest payments is on.</p>
      {explained !== null && shortcuts.length === 0 ? (
        <p>Same as the direct debts: nothing is routed through anyone.</p>
      ) : shortcuts.length > 0 && shortcuts.length <= MAX_EXPLAINED_SHORTCUTS ? (
        <ul className="space-y-1.5">
          {shortcuts.map((s) => (
            <li key={`${s.from}-${s.via}-${s.to}`}>{shortcutSentence({ name: nameOf, me: myMemberId }, s, money.full)}</li>
          ))}
        </ul>
      ) : (
        <p>Some money goes to someone the payer did not owe directly. Everyone still ends up exactly even.</p>
      )}
    </div>
  );
}

/** Creator-only switch between direct debts and the fewest-payments plan. */
export function SimplifySetting({ groupId, simplify }: { groupId: string; simplify: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await setSimplifyDebts(groupId, next);
    } catch (err) {
      setError((err as Error).message || 'Could not change this.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 border-t border-slate-200 pt-3">
      <label className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 ${busy ? 'opacity-60' : ''}`}>
        <span className="min-w-0">
          <span className="block text-base font-semibold">Suggest fewest payments</span>
          <span className="block text-sm text-pretty text-slate-500">
            {simplify
              ? 'On: Settle up may route a debt through fewer payments. Everyone sees the same plan.'
              : 'Off: Settle up asks each person to pay exactly who they owe. Only you can change this.'}
          </span>
        </span>
        <Switch checked={simplify} onChange={(next) => void change(next)} label="Suggest fewest payments" />
      </label>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** Everyone's balance, over a bar of what they paid with a mark at their share. */
function Paid({ groupId, balances, members, myMemberId, canAct }: BalancesProps) {
  const money = useMoney();
  const [excludePersonal, setExcludePersonal] = useState(true);
  const { expenses, loading, error } = useAllExpenses(groupId);
  const personStyle = usePersonStyle();
  const totals = useMemo(
    () => (loading || error ? null : memberTotals(expenses, members.map((m) => m.id), { excludePersonal })),
    [expenses, loading, error, members, excludePersonal],
  );
  const of = new Map(totals?.members.map((m) => [m.memberId, m]));
  const longest = Math.max(1, ...(totals?.members.map((m) => Math.max(m.paidPaise, m.sharePaise)) ?? []));
  const paid = (id: string) => of.get(id)?.paidPaise ?? 0;
  const ordered = [...members].sort(
    (a, b) => Number(b.id === myMemberId) - Number(a.id === myMemberId) || paid(b.id) - paid(a.id),
  );

  return (
    <div className="space-y-4">
      <section>
        <Heading className="pb-2" aside={totals && `${excludePersonal ? 'group' : 'total'} spending ${money(totals.totalPaise)}`}>
          Everyone’s balance
        </Heading>
        <ul>
          {ordered.map((member) => {
            const m = of.get(member.id);
            const isMe = member.id === myMemberId;
            return (
              <li key={member.id} className="flex items-center gap-3 border-t border-slate-200 py-2.5">
                <Avatar id={member.id} name={member.name} photoURL={member.photoURL} className="size-9" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    {isMe && canAct ? (
                      <InlineEdit
                        value={member.name}
                        label="Your name in this group"
                        maxLength={MAX_SLOT_NAME}
                        failureMessage="Could not rename."
                        onSave={(next) => renameMember(groupId, member.id, next)}
                        className="min-w-0"
                        displayClassName="text-base font-semibold hover:bg-slate-100"
                        inputClassName="text-base"
                      />
                    ) : (
                      <span className="truncate text-base font-semibold">
                        {member.name}
                        {member.uid === null && <span className="ml-1.5 text-xs font-normal text-slate-500">not joined</span>}
                      </span>
                    )}
                    <Money paise={netFor(balances, member.id)} colored className="text-lg font-bold" />
                  </div>
                  <span aria-hidden className="relative mt-1.5 block h-2.5 rounded-[4px] bg-track">
                    {m && (
                      <>
                        <span
                          className="block h-full rounded-[4px]"
                          style={{ width: `${(m.paidPaise / longest) * 100}%`, background: personStyle(member.id, member.name).background }}
                        />
                        <span
                          className="absolute -top-[3px] h-4 w-0.5 -translate-x-1/2 bg-slate-900"
                          style={{ left: `${(m.sharePaise / longest) * 100}%` }}
                        />
                      </>
                    )}
                  </span>
                  {m && totals && (
                    <p className="mt-1 flex flex-wrap justify-between gap-x-3 text-sm text-slate-500">
                      <span>
                        paid <span className="tabular">{money(m.paidPaise)}</span>
                        {m.paidPaise > 0 && ` (${sharePercent(m.paidPaise, totals.totalPaise)})`}
                      </span>
                      <span>
                        share <span className="tabular">{money(m.sharePaise)}</span>
                      </span>
                      {!excludePersonal && m.personalPaise > 0 && (
                        <span className="w-full">
                          including <span className="tabular">{money(m.personalPaise)}</span> personal
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {loading && <Loading />}
        <ErrorNote>{error?.message}</ErrorNote>
      </section>

      {totals && (
        <>
          <p className="text-sm text-pretty text-slate-500">
            The bar is what came out of their pocket; the line across it marks their share, what they used. Payments
            between members are not in the bars, but they are in the balance.
            {excludePersonal && totals.personalPaise > 0 && ` ${money(totals.personalPaise)} of personal expenses left out.`}
          </p>
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <span className="min-w-0">
              <span className="block text-base font-semibold">Exclude personal expenses</span>
              <span className="block text-sm text-slate-500">Ones someone paid for only themselves</span>
            </span>
            <Switch checked={excludePersonal} onChange={setExcludePersonal} label="Exclude personal expenses" />
          </label>
        </>
      )}
    </div>
  );
}
