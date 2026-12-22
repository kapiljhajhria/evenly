import { Link } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';
import type { Section } from '../../lib/transitions.js';



/** The group's five parts, under the title on every one of them. */
export function GroupNav({ groupId, current, hasExpenses }: { groupId: string; current: Section; hasExpenses: boolean }) {
  const home = `/group/${groupId}`;
  const items: [Section, string, string][] = [
    ['expenses', 'Expenses', home],
    ['balances', 'Balances', `${home}?view=balances`],
    ['tabs', 'Tabs', `${home}/tabs`],
    // Nothing to chart before the first expense.
    ...(hasExpenses ? ([['insights', 'Insights', `${home}/insights`]] as [Section, string, string][]) : []),
    ['export', 'Export', `${home}?view=export`],
  ];
  return (
    <nav aria-label="Group" className="flex justify-between gap-2 overflow-x-auto min-[360px]:gap-3 [scrollbar-width:none] sm:justify-start sm:gap-8">
      {items.map(([key, label, to]) => (
        <Link
          key={key}
          to={to}
          // Moving between parts is not a step back through history: Back leaves the group.
                    replace
          // The frame decides where the next part starts.
          preventScrollReset

          aria-current={key === current ? 'page' : undefined}
          className="relative flex min-h-12 shrink-0 items-center text-sm font-medium min-[360px]:text-base text-slate-500 transition hover:text-slate-900  aria-[current=page]:font-bold aria-[current=page]:text-slate-900"
        >
                    {label}
          {key === current && <span aria-hidden className="vt-mark absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-slate-900" />}
        </Link>
      ))}
    </nav>
  );
}

/** Everyone in the group, joined or not: a bare "1 open" would read as the member count. */
export function MembersLink({ groupId, members }: { groupId: string; members: readonly WithId<Member<Timestamp>>[] }) {
  const count = members.length;
  const openSlots = members.filter((m) => m.uid === null).length;
  return (
    <Link
      to={`/group/${groupId}/members`}
      aria-label={`${count} members, ${openSlots} not joined yet`}
      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-1 text-base font-semibold hover:bg-current/10 sm:px-3"
    >
      {/* A phone's top bar also carries the theme and account buttons: icon
          and count there, so the group's name keeps its room. */}
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M16 21a6 6 0 0 0-12 0M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21a5 5 0 0 0-4-4.9M16 4.1a4 4 0 0 1 0 7.8" strokeLinecap="round" />
      </svg>
      <span className="tabular">{count}</span>
      {openSlots > 0 && (
        <span className="hidden font-normal opacity-80 sm:inline">· {openSlots} to join</span>
      )}
    </Link>
  );
}
