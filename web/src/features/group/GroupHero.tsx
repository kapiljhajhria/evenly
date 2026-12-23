import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { BalanceMap, Member, Money, PairDebt, WithId } from '@app/shared';
import { netFor, paymentPlan } from '@app/shared';
import { usePersonStyle } from '../../components/people.js';
import { useTween } from '../../lib/useTween.js';
import type { MemberSides } from './totals.js';
import { useMoney } from '../../lib/money.js';

/** Above this share of the row, a bar leaves no room for the amount beside it. */
const STACK_ABOVE = 42;

/** One full-size bar with what it stands for and how much. */
export function AmountBar({ label, amount, className = 'bg-bar text-on-bar' }: { label: string; amount: string; className?: string }) {
  return (
    <div className={`flex h-[78px] flex-col justify-between rounded-xl px-3.5 py-3 ${className}`}>
      <span className="truncate text-sm leading-none font-medium">{label}</span>
      <span className="tabular text-[27px] leading-none font-bold">{amount}</span>
    </div>
  );
}

/**
 * A full bar, and under it the shorter one it is measured against; the gap is
 * the figure that matters, so the figure stands in it.
 */
export function TwoBars({
  label,
  amount,
  part,
  partClassName = 'bg-bar',
  figure,
  note,
}: {
  label: string;
  amount: number;
  part: number;
  partClassName?: string;
  figure: string;
  note: ReactNode;
}) {
  const money = useMoney();
  const percent = amount > 0 ? Math.min(100, (part / amount) * 100) : 0;
  const width = part > 0 ? Math.max(percent, 4) : 0;
  const stacked = percent > STACK_ABOVE;
  return (
    <div className="space-y-[7px]">
      <AmountBar label={label} amount={money(amount)} />
      <div className={stacked ? 'space-y-3' : 'flex min-h-[78px]'}>
        {width > 0 && (
          <div aria-hidden className={`shrink-0 rounded-xl ${stacked ? 'h-9' : ''} ${partClassName}`} style={{ width: `${width}%` }} />
        )}
        <div className={`flex min-w-0 flex-col justify-center ${!stacked && width > 0 ? 'pl-3.5' : ''}`}>
          <Figure figure={figure} note={note} />
        </div>
      </div>
    </div>
  );
}

export function Figure({ figure, note }: { figure: string; note: ReactNode }) {
  return (
    <>
      <p className="tabular text-[clamp(2.25rem,11.8vw,2.875rem)] leading-[0.86] font-extrabold tracking-tight">{figure}</p>
      <p className="mt-2 text-sm leading-tight font-semibold text-pretty">{note}</p>
    </>
  );
}

/**
 * Where you stand, drawn: what you put in over what you used, the difference,
 * and that difference divided among the people it comes from or goes to.
 */
export function GroupHero({
  groupId,
  balances,
  debts,
  simplify,
  members,
  me,
  sides,
}: {
  groupId: string;
  balances: BalanceMap;
  debts: PairDebt[];
  simplify: boolean;
  members: WithId<Member<Timestamp>>[];
  me: string;
  /** Null until every entry is loaded: then only the balance itself is shown. */
  sides: MemberSides | null;
}) {
  const money = useMoney();
  const personStyle = usePersonStyle();
  const net = netFor(balances, me);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Someone';
  const plan = paymentPlan({ balances, debts, simplify });
  const others = plan
    .filter((t) => (net > 0 ? t.to === me : t.from === me))
    .map((t) => ({ id: net > 0 ? t.from : t.to, paise: t.amountPaise }))
    .sort((a, b) => b.paise - a.paise);
  // Direct debts can run both ways at once: owed by Esha, and owing Divya.
  const otherWay = plan.filter((t) => (net > 0 ? t.from === me : t.to === me));
  // Three columns: with more people than that, the last one counts the rest.
  const named = others.length > 3 ? others.slice(0, 2) : others;
  const rest = others.slice(named.length);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-end lg:gap-10">
      <Bars key={groupId} id={`${groupId}/${me}`} net={net} sides={sides} open={others.length + otherWay.length > 0} />
      {others.length + otherWay.length > 0 && (
        <div className="space-y-3">
          {others.length > 0 && <div
            role="img"
            aria-label={`${others.length} ${others.length === 1 ? 'person' : 'people'}, each as wide as their amount`}
            className="flex h-3.5 gap-0.5 overflow-hidden rounded-[5px] bg-edge shadow-[0_0_0_2px_var(--color-edge)]"
          >
            {others.map((other) => (
              <span
                key={other.id}
                className="min-w-1 transition-[flex-grow] duration-700 ease-(--ease)"
                style={{ flex: `${other.paise} 0 0`, background: personStyle(other.id, nameOf(other.id)).background }}
              />
            ))}
          </div>}
          <ul className="flex divide-x divide-current/25">
            {named.map((other) => (
              <li key={other.id} className="min-w-0 flex-1 px-2 first:pl-0 last:pr-0 min-[380px]:px-3">
                <Link to={`/group/${groupId}/settle`} className="block min-h-11 rounded-sm">
                  <span className="flex items-center gap-1.5 text-sm">
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-[3px] shadow-[0_0_0_1.5px_var(--color-edge)]"
                      style={{ background: personStyle(other.id, nameOf(other.id)).background }}
                    />
                    <span className="truncate">{net > 0 ? `${nameOf(other.id)} owes` : `to ${nameOf(other.id)}`}</span>
                  </span>
                  <span className="tabular block text-[17px] leading-snug font-bold min-[380px]:text-[19px]">{money(other.paise)}</span>
                </Link>
              </li>
            ))}
            {rest.length > 0 && (
              <li className="min-w-0 flex-1 pl-2 min-[380px]:pl-3">
                <Link to={`/group/${groupId}?view=balances`} replace className="block min-h-11 rounded-sm">
                  <span className="block truncate text-sm">
                    {rest.length} more{net > 0 ? ' owe' : ''}
                  </span>
                  <span className="tabular block text-[17px] leading-snug font-bold min-[380px]:text-[19px]">

                    {money(rest.reduce((sum, other) => sum + other.paise, 0))}
                  </span>
                </Link>
              </li>
            )}
          </ul>
          {otherWay.length > 0 && (
            <Link to={`/group/${groupId}/settle`} className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
              {net > 0
                ? `You ${others.length > 0 ? 'also ' : ''}owe ${listed(otherWay.map((t) => nameOf(t.to)))} ${money(sum(otherWay))}`
                : `${listed(otherWay.map((t) => nameOf(t.from)))} ${otherWay.length === 1 ? 'owes' : 'owe'} you ${money(sum(otherWay))}`}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

const sum = (debts: PairDebt[]) => debts.reduce((total, debt) => total + debt.amountPaise, 0);
const listed = (names: string[]) => (names.length > 2 ? `${names.length} people` : names.join(' and '));

function Bars({ id, net, sides, open }: { id: string; net: number; sides: MemberSides | null; open: boolean }) {
  const money = useMoney();
  // The bars and the figure run together from the last position to this one.
  const putIn = useTween(`${id}/in`, sides && sides.paidPaise + sides.sentPaise);
  const used = useTween(`${id}/used`, sides && sides.sharePaise + sides.receivedPaise);
  const figure = money(Math.abs(useTween(`${id}/net`, net)));
  if (net === 0) {
    return (
      <div className="space-y-4">
        {sides && putIn > 0 && (
          <div className="space-y-[7px]">
            <AmountBar label={inLabel(sides)} amount={money(putIn)} />
            <AmountBar label={shareLabel(sides, money)} amount={money(used)} />
          </div>
        )}
        <Figure figure="Even." note={open ? 'in total, with payments still to make' : 'You are all settled up'} />
      </div>
    );
  }
  if (!sides) {
    return (
      <div className="py-2">
        <Figure figure={figure} note={net > 0 ? 'you are owed' : 'you owe'} />
      </div>
    );
  }
  if (net > 0) {
    return (
      <TwoBars
        label={inLabel(sides)}
        amount={putIn}
        part={used}
                figure={figure}
        note={
          sides.receivedPaise > 0
            ? `comes back, after your ${money(sides.sharePaise)} share and ${money(sides.receivedPaise)} paid to you`
            : `comes back, after your ${money(sides.sharePaise)} share`
        }
      />
    );
  }
  return (
    <TwoBars
      label={shareLabel(sides, money)}
      amount={used}
      part={putIn}
            figure={figure}
      note={
        sides.paidPaise + sides.sentPaise > 0
          ? `you owe, after the ${money(sides.paidPaise + sides.sentPaise)} you put in`
          : 'you owe'
      }
    />
  );
}

const inLabel = (sides: MemberSides) => (sides.sentPaise > 0 && sides.paidPaise === 0 ? 'You paid others' : 'You put in');
const shareLabel = (sides: MemberSides, money: Money) =>
  sides.receivedPaise > 0 ? `Your share, and ${money(sides.receivedPaise)} paid to you` : 'Your share';
