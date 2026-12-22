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
        <nav aria-label="Group" className="flex items-center gap-2">
            {/* Sized to the screen, so all five fit beside the gear. If they ever don't, they scroll and it stays. */}
      <div className="flex min-w-0 flex-1 justify-between gap-1.5 overflow-x-auto [scrollbar-width:none] sm:justify-start sm:gap-8">
      {items.map(([key, label, to]) => (
        <Link
          key={key}
          to={to}
          // Moving between parts is not a step back through history: Back leaves the group.
                    replace
          // The frame decides where the next part starts.
          preventScrollReset

          aria-current={key === current ? 'page' : undefined}
          className="relative flex min-h-12 shrink-0 items-center text-[length:min(1rem,4vw)] font-medium text-slate-500 transition hover:text-slate-900  aria-[current=page]:font-bold aria-[current=page]:text-slate-900"
        >
                    {label}
          {key === current && <span aria-hidden className="vt-mark absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-slate-900" />}
        </Link>
                        ))}
      </div>
      <Link
        to={`${home}/settings`}
        aria-label="Group settings"
        title="Group settings"
        className="relative -mr-1 grid min-h-12 w-7 shrink-0 place-items-center text-slate-500 transition hover:text-slate-900 after:absolute after:inset-y-0 after:-right-1 after:-left-2 "
      >
        <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5" />
          <circle cx="12" cy="12" r="6.6" />
        </svg>
      </Link>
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
