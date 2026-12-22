import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { CategorySpend, DaySpend, InsightRange, Insights, Member, MemberSpend, WithId } from '@app/shared';
import { computeInsights, filterToRange, rangeSteps, sharePercent, formatDate, formatPaise, UNCATEGORIZED } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useOnline } from '../../hooks/useOnline.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useAllExpenses } from '../../hooks/useExpenses.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell } from '../../components/Layout.js';
import { Avatar, Card, EmptyState, ErrorNote, FullPageSpinner, Heading, rupees } from '../../components/ui.js';
import { GroupNav, MembersLink } from '../group/GroupNav.js';
import { dayLabel } from '../expense/days.js';
import { PlacesSection } from './PlacesSection.js';
import { TimeRange } from './TimeRange.js';

/**
 * Where the group's money went: by person, by category, by day — for the
 * whole group or one member, optionally narrowed to one category and to a
 * stretch of time (see TimeRange). Computed from every expense in that
 * range (see computeInsights); payments and deleted entries
 * never count as spending.
 */
export function InsightsPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const online = useOnline();
  const { group, loading: groupLoading } = useGroup(groupId);
  const { members, byId, loading: membersLoading } = useMembers(groupId);
  const { expenses: allExpenses, loading: expensesLoading, error } = useAllExpenses(groupId);
  const dateFormat = useDisplayDateFormat();

  const [memberId, setMemberId] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  // Null: everything. Otherwise the first and last expense in view, inclusive.
  const [range, setRange] = useState<InsightRange | null>(null);

  // Everything below sees only the expenses inside the chosen time range.
  const steps = useMemo(() => rangeSteps(allExpenses), [allExpenses]);
  const expenses = useMemo(() => filterToRange(allExpenses, steps, range), [allExpenses, steps, range]);

  const memberIds = useMemo(() => members.map((m) => m.id), [members]);
  const insights = useMemo(
    () => computeInsights(expenses, memberIds, { memberId, category }),
    [expenses, memberIds, memberId, category],
  );

  const back = `/group/${groupId}`;
  if (!online && (groupLoading || !group)) {
    return (
      <AppShell title="Insights" back={back}>
        <EmptyState title="You’re offline" body="Insights will load as soon as you’re connected again." />
      </AppShell>
    );
  }
  if (groupLoading || membersLoading || expensesLoading) return <FullPageSpinner />;
  if (!group || !groupId) {
    return (
      <AppShell title="Insights" back="/">
        <ErrorNote>This group is not available to you.</ErrorNote>
      </AppShell>
    );
  }

  const myMemberId = members.find((m) => m.uid === user?.uid)?.id ?? null;
  const nameOf = (id: string): string => (id === myMemberId ? 'You' : (byId[id]?.name ?? 'Removed member'));
  // You first, then everyone else as they appear in the group.
  const ordered = [...members].sort((a, b) => Number(b.id === myMemberId) - Number(a.id === myMemberId));
  const hasAnySpending = allExpenses.some((e) => e.type === 'expense' && !e.deletedAt);
  const activeCategory = category ? insights.categories.find((c) => c.key === category) : null;

  return (
    <AppShell
      title={group.name}
      back="/"
      width="wide"
      members={members}
      me={myMemberId}
      action={<MembersLink groupId={groupId} members={members} />}
      nav={<GroupNav groupId={groupId} current="insights" hasExpenses={Boolean(group.lastExpenseAt)} />}
    >
      {!hasAnySpending ? (
        <EmptyState
          title="Nothing spent yet"
          body="Once expenses are added, you'll see who spent what, on what, and when."
        />
      ) : (
        <div className="space-y-6">
          <ErrorNote>{error?.message}</ErrorNote>

          <ScopePicker
            members={ordered}
            myMemberId={myMemberId}
            value={memberId}
            onChange={(next) => setMemberId(next)}
          />

          <Hero
            insights={insights}
            scopeName={memberId === null ? null : nameOf(memberId)}
            isMe={memberId !== null && memberId === myMemberId}
            groupTotal={memberId === null ? null : groupTotalFor(expenses, memberIds, category)}
            dateFormat={dateFormat}
            activeCategory={activeCategory ?? null}
            onClearCategory={() => setCategory(null)}
          />

          <TimeRange steps={steps} range={range} onChange={setRange} dateFormat={dateFormat} />

          <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-12 lg:[&>*]:border-t lg:[&>*]:pt-5">
            <CategoryBreakdown
              categories={insights.categories}
              selected={category}
              onSelect={(key) => setCategory((current) => (current === key ? null : key))}
              title={memberId === null ? 'Where it went' : `Where ${memberId === myMemberId ? 'your' : `${nameOf(memberId)}'s`} share went`}
            />
            <MemberBreakdown
              members={insights.members}
              nameOf={nameOf}
              membersById={byId}
              selected={memberId}
              onSelect={(id) => setMemberId((current) => (current === id ? null : id))}
              categoryFiltered={category !== null}
              hasSettlements={expenses.some((e) => e.type === 'settlement' && !e.deletedAt)}
            />
          </div>

          <PlacesSection expenses={expenses} memberId={memberId} category={category} dateFormat={dateFormat} />

          <DayBreakdown
            days={insights.days}
            nameOf={nameOf}
            dateFormat={dateFormat}
            perPerson={memberId === null}
          />
        </div>
      )}
    </AppShell>
  );
}

/** The group total in the same category scope, so a member's share can be shown as a fraction of it. */
function groupTotalFor(
  expenses: Parameters<typeof computeInsights>[0],
  memberIds: readonly string[],
  category: string | null,
): number {
  return computeInsights(expenses, memberIds, { category }).totalPaise;
}

// ------------------------------------------------------------------ scope

function ScopePicker({
  members,
  myMemberId,
  value,
  onChange,
}: {
  members: WithId<Member<Timestamp>>[];
  myMemberId: string | null;
  value: string | null;
  onChange: (memberId: string | null) => void;
}) {
  const chip = (on: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-btn pr-3.5 text-base transition active:scale-[0.97] ${
      on ? 'bg-brand-600 font-bold text-on-solid' : 'bg-white ring-1 ring-slate-200 ring-inset hover:ring-slate-400'
    }`;
  return (
    <div role="radiogroup" aria-label="Show spending for" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={`${chip(value === null)} pl-3.5`}>
        Everyone
      </button>
      {members.map((member) => (
        <button
          key={member.id}
          type="button"
          role="radio"
          aria-checked={value === member.id}
          onClick={() => onChange(member.id)}
          className={`${chip(value === member.id)} pl-1.5`}
        >
          <Avatar id={member.id} name={member.name} photoURL={member.photoURL} className="size-8" />
          {member.id === myMemberId ? 'You' : member.name}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- hero

function Hero({
  insights,
  scopeName,
  isMe,
  groupTotal,
  dateFormat,
  activeCategory,
  onClearCategory,
}: {
  insights: Insights;
  scopeName: string | null;
  isMe: boolean;
  groupTotal: number | null;
  dateFormat: Parameters<typeof formatDate>[1];
  activeCategory: CategorySpend | null;
  onClearCategory: () => void;
}) {
  const perDay = insights.spanDays > 0 ? Math.round(insights.totalPaise / insights.spanDays) : 0;
  const eyebrow = scopeName === null ? 'Group spent' : isMe ? 'Your share' : `${scopeName}'s share`;
  const fraction = groupTotal ? Math.round((insights.totalPaise / groupTotal) * 100) : null;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <p className="text-base font-semibold">{eyebrow}</p>
          <p className="tabular mt-0.5 text-[clamp(3rem,15vw,4rem)] leading-none font-extrabold tracking-tight">
            {rupees(insights.totalPaise)}
          </p>
          {activeCategory && (
            <button
              type="button"
              onClick={onClearCategory}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-btn bg-amber-50 px-3.5 text-base font-semibold text-amber-900"
              aria-label={`Showing ${activeCategory.label} only. Show all categories`}
            >
              <span aria-hidden>{activeCategory.emoji}</span> {activeCategory.label} only
              <span aria-hidden>×</span>
            </button>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:flex sm:gap-x-10">
          {scopeName !== null && (
            <Stat label={isMe ? 'You paid' : `${scopeName} paid`} value={rupees(insights.paidPaise)} />
          )}
          {fraction !== null && <Stat label="Of the group's spend" value={`${fraction}%`} />}
          <Stat label={insights.count === 1 ? 'Expense' : 'Expenses'} value={String(insights.count)} />
          {insights.spanDays > 1 && <Stat label="Per day, on average" value={rupees(perDay)} />}
        </dl>
      </div>

      {insights.firstDate && (
        <p className="mt-4 text-sm text-pretty text-slate-500">
          {insights.firstDate === insights.lastDate
            ? `On ${formatDate(insights.firstDate, dateFormat)}`
            : `${formatDate(insights.firstDate, dateFormat)} – ${formatDate(insights.lastDate!, dateFormat)} · ${insights.spanDays} days`}
          . Payments between members aren’t spending, so they’re left out.
        </p>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="tabular text-xl font-bold">{value}</dd>
    </div>
  );
}

// ------------------------------------------------------------- categories

function CategoryBreakdown({
  categories,
  selected,
  onSelect,
  title,
}: {
  categories: CategorySpend[];
  selected: string | null;
  onSelect: (key: string) => void;
  title: string;
}) {
  const total = categories.reduce((sum, c) => sum + c.paise, 0);
  const max = Math.max(1, ...categories.map((c) => c.paise));
  const untagged = categories.find((c) => c.key === UNCATEGORIZED);

  return (
    <Card className="space-y-4">
      <SectionTitle title={title} hint="Tap a category to see only that." />
      {categories.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing in this view.</p>
      ) : (
        <ul className="space-y-1">
          {categories.map((c, index) => {
            const on = selected === c.key;
            const dim = selected !== null && !on;
            const share = sharePercent(c.paise, total);
            return (
              <li key={c.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(c.key)}
                  className={`w-full rounded-xl py-2 text-left transition ${on ? 'bg-track px-2' : ''} ${dim ? 'opacity-55' : ''}`}
                >
                  <span className="flex items-baseline gap-2 text-base">
                    <span aria-hidden className="w-6 text-center text-lg leading-none">{c.emoji}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.label}</span>
                    <span className="tabular text-sm text-slate-500">{share}</span>
                    <span className="tabular min-w-20 text-right text-lg font-bold">{rupees(c.paise)}</span>
                  </span>
                  <Bar
                    fraction={c.paise / max}
                    color={c.key === UNCATEGORIZED ? 'var(--color-slate-400)' : `var(--person-${index % 9})`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {untagged && untagged.count > 0 && (
        <p className="text-sm text-pretty text-slate-500">
          {untagged.emoji} {untagged.count === 1 ? '1 expense has' : `${untagged.count} expenses have`} no category.
          Open {untagged.count === 1 ? 'it' : 'one'} and pick a category to sharpen this picture.
        </p>
      )}
    </Card>
  );
}

/** The bar under a row; the row's text carries the exact value. */
function Bar({ fraction, color }: { fraction: number; color: string }) {
  return (
    <span aria-hidden className="mt-1.5 block h-3.5 rounded-[5px] bg-track">
      <span
        className="block h-full rounded-[5px] transition-[width]"
        style={{ width: `${Math.max(fraction * 100, fraction > 0 ? 2 : 0)}%`, background: color }}
      />
    </span>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <Heading>{title}</Heading>
      {hint && <p className="text-sm text-pretty text-slate-500">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- members

function MemberBreakdown({
  members,
  nameOf,
  membersById,
  selected,
  onSelect,
  categoryFiltered,
  hasSettlements,
}: {
  members: MemberSpend[];
  nameOf: (id: string) => string;
  membersById: Record<string, WithId<Member<Timestamp>>>;
  selected: string | null;
  onSelect: (memberId: string) => void;
  /** A category is picked: the gap is for that category only, so it is not "owes". */
  categoryFiltered: boolean;
  /** Payments between members exist, so paid vs share is not the live balance. */
  hasSettlements: boolean;
}) {
  const visible = members.filter((m) => m.paidPaise > 0 || m.sharePaise > 0);
  const max = Math.max(1, ...visible.map((m) => Math.max(m.sharePaise, m.paidPaise)));
  const width = (paise: number) => `${Math.max((paise / max) * 100, paise > 0 ? 2 : 0)}%`;

  return (
    <Card className="space-y-4">
      <SectionTitle
        title="Who spent what"
        hint="Paid is what came out of their pocket; share is their part of the bills. The gap between the two is what they owe, or are owed."
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-6 rounded-sm bg-bar" /> Paid
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-6 rounded-sm bg-slate-400" /> Share of bills
        </span>
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing in this view.</p>
      ) : (
        <ul className="space-y-1">
          {visible.map((m) => {
            const on = selected === m.memberId;
            const dim = selected !== null && !on;
            const member = membersById[m.memberId];
            const gap = m.sharePaise - m.paidPaise;
            return (
              <li key={m.memberId}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(m.memberId)}
                  className={`flex w-full items-start gap-3 rounded-xl py-2.5 text-left transition ${on ? 'bg-track px-2' : ''} ${dim ? 'opacity-55' : ''}`}
                >
                  <Avatar id={m.memberId} name={member?.name ?? '?'} photoURL={member?.photoURL} className="mt-0.5 size-10" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2 text-base">
                      <span className="truncate font-semibold">{nameOf(m.memberId)}</span>
                      {!categoryFiltered && (
                        <span
                          className={`tabular shrink-0 text-base font-bold ${gap > 0 ? 'text-red-600' : gap < 0 ? 'text-emerald-600' : 'text-slate-400'}`}
                        >
                          {gap > 0 ? `owes ${rupees(gap)}` : gap < 0 ? `is owed ${rupees(-gap)}` : 'even'}
                        </span>
                      )}
                    </span>
                    <span className="mt-1.5 grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-2 gap-y-1 text-sm">
                      <span className="text-slate-500">Paid</span>
                      <span aria-hidden className="block h-3 rounded-sm bg-track">
                        <span className="block h-full rounded-sm bg-bar transition-[width]" style={{ width: width(m.paidPaise) }} />
                      </span>
                      <span className="tabular w-20 text-right font-bold">{rupees(m.paidPaise)}</span>
                      <span className="text-slate-500">Share</span>
                      <span aria-hidden className="block h-3 rounded-sm bg-track">
                        <span className="block h-full rounded-sm bg-slate-400 transition-[width]" style={{ width: width(m.sharePaise) }} />
                      </span>
                      <span className="tabular w-20 text-right text-slate-700">{rupees(m.sharePaise)}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-sm text-pretty text-slate-500">
        {selected !== null ? (
          <>
            Showing the whole page from <span className="font-semibold text-slate-900">{nameOf(selected)}</span>&apos;s side.
            Tap the name again, or <span className="font-semibold text-slate-900">Everyone</span> at the top, to go back.
          </>
        ) : (
          'Tap a name to see the whole page from their side: where their share went, by day and by place.'
        )}
        {hasSettlements && !categoryFiltered && (
          <> Owes and is owed here are before any payments between members; the group page has the live balances.</>
        )}
      </p>
    </Card>
  );
}

// ------------------------------------------------------------------- days

/** Above this many calendar days the chart shows only days with spending. */
const MAX_CONTINUOUS_DAYS = 62;

function DayBreakdown({
  days,
  nameOf,
  dateFormat,
  perPerson,
}: {
  days: DaySpend[];
  nameOf: (id: string) => string;
  dateFormat: Parameters<typeof formatDate>[1];
  perPerson: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (days.length === 0) {
    return (
      <Card>
        <SectionTitle title="Day by day" />
        <p className="mt-2 text-sm text-slate-500">Nothing in this view.</p>
      </Card>
    );
  }
  const newestFirst = [...days].reverse();
  const busiest = days.reduce((top, d) => (d.paise > top.paise ? d : top), days[0]!);

  return (
    <Card className="space-y-4">
      <SectionTitle
        title="Day by day"
        hint={`Busiest: ${formatDate(busiest.date, dateFormat)} (${shortWeekday(busiest.date)}), ${rupees(busiest.paise)}.`}
      />
      {days.length > 1 && (
        <DayChart days={days} selected={open} onSelect={(date) => setOpen(date)} dateFormat={dateFormat} />
      )}

      <ul className="divide-y divide-slate-200 border-y border-slate-200">
        {newestFirst.map((day) => {
          const isOpen = open === day.date;
          return (
            <li key={day.date} id={`day-${day.date}`}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : day.date)}
                className="flex min-h-16 w-full items-center gap-3 py-3 text-left transition active:opacity-70"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold">
                    {formatDate(day.date, dateFormat)}
                    <span className="ml-2 text-sm font-normal text-slate-500">{dayLabel(day.date)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-slate-500">
                    {day.byCategory.slice(0, 4).map((c) => `${c.emoji} ${c.label}`).join('  ·  ')}
                    {day.byCategory.length > 4 ? `  · +${day.byCategory.length - 4}` : ''}
                  </span>
                </span>
                <span className="text-right">
                  <span className="tabular block text-lg font-bold">{rupees(day.paise)}</span>
                  <span className="block text-sm text-slate-500">
                    {day.count} {day.count === 1 ? 'expense' : 'expenses'}
                  </span>
                </span>
                <svg
                  viewBox="0 0 24 24"
                  className={`size-5 shrink-0 text-slate-500 transition ${isOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden
                >
                  <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              {isOpen && (
                <div className="grid gap-5 pb-4 text-base sm:grid-cols-2">
                  <BreakdownList
                    title="By category"
                    rows={day.byCategory.map((c) => ({ key: c.key, label: `${c.emoji}  ${c.label}`, paise: c.paise }))}
                  />
                  {perPerson && (
                    <BreakdownList
                      title="Each person's share"
                      rows={Object.entries(day.byMember)
                        .sort((a, b) => b[1] - a[1])
                        .map(([id, paise]) => ({ key: id, label: nameOf(id), paise }))}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function BreakdownList({ title, rows }: { title: string; rows: { key: string; label: string; paise: number }[] }) {
  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-slate-500">{title}</p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.key} className="flex justify-between gap-3">
            <span className="truncate">{row.label}</span>
            <span className="tabular font-semibold">{rupees(row.paise)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function shortWeekday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS_SHORT[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()] ?? '';
}

/** Every calendar day from first to last, so quiet days show as gaps. */
function fillDays(days: DaySpend[]): { date: string; paise: number }[] {
  const toUtc = (date: string) => {
    const [y, m, d] = date.split('-').map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  const first = toUtc(days[0]!.date);
  const last = toUtc(days[days.length - 1]!.date);
  const span = Math.round((last - first) / 86_400_000) + 1;
  if (span > MAX_CONTINUOUS_DAYS) return days;
  const byDate = new Map(days.map((d) => [d.date, d.paise]));
  return Array.from({ length: span }, (_, i) => {
    const at = new Date(first + i * 86_400_000);
    const date = `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`;
    return { date, paise: byDate.get(date) ?? 0 };
  });
}

/**
 * One column per day. Tapping a column opens that day in the list below;
 * hovering shows the readout above the chart. The list is the table view.
 */
function DayChart({
  days,
  selected,
  onSelect,
  dateFormat,
}: {
  days: DaySpend[];
  selected: string | null;
  onSelect: (date: string) => void;
  dateFormat: Parameters<typeof formatDate>[1];
}) {
  const [hover, setHover] = useState<string | null>(null);
  const series = fillDays(days);
  const max = Math.max(1, ...series.map((d) => d.paise));
  const focus = series.find((d) => d.date === (hover ?? selected)) ?? null;
  const height = 140;
  const gap = series.length > 40 ? 1 : 2;

  return (
    <div>
      <p className="tabular mb-2 h-6 text-base text-slate-600" aria-live="polite">
        {focus ? (
          <>
            <span className="font-bold text-slate-900">{formatDate(focus.date, dateFormat)}</span>{' '}
            <span className="text-slate-500">{shortWeekday(focus.date)}</span> · {rupees(focus.paise)}
          </>
        ) : (
          <span className="text-slate-500">Tap a day to see its breakdown</span>
        )}
      </p>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        {/* Baseline and a quiet half-way guide; the readout carries exact values. */}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-slate-200" />
        <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-slate-100" style={{ bottom: height / 2 }} />
        <div className="absolute inset-0 flex items-end justify-around" style={{ gap }}>
          {series.map((d) => {
            const on = d.date === selected;
            const hot = d.date === hover;
            return (
              <button
                key={d.date}
                type="button"
                disabled={d.paise === 0}
                onClick={() => {
                  onSelect(d.date);
                  document.getElementById(`day-${d.date}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                onMouseEnter={() => setHover(d.date)}
                onFocus={() => setHover(d.date)}
                onBlur={() => setHover(null)}
                aria-label={`${formatDate(d.date, dateFormat)}: ${formatPaise(d.paise)}`}
                className="group flex h-full max-w-14 min-w-0 flex-1 items-end disabled:cursor-default"
              >
                <span
                  className={`block w-full rounded-[5px] transition-colors ${
                    on ? 'bg-bar' : hot ? 'bg-slate-500' : 'bg-(--person-0)'
                  }`}
                  style={{ height: d.paise === 0 ? 0 : `${Math.max(3, (d.paise / max) * 100)}%` }}
                />
              </button>
            );
          })}
        </div>
      </div>
      {series.length <= 14 ? (
        // Few enough days to label each column: weekday over day of month.
        <div className="mt-1.5 flex justify-around text-center text-xs leading-tight text-slate-500" style={{ gap }} aria-hidden>
          {series.map((d) => (
            <span key={d.date} className={`max-w-14 min-w-0 flex-1 ${d.date === selected ? 'font-semibold text-slate-900' : ''}`}>
              {shortWeekday(d.date)}
              <span className="tabular block">{Number(d.date.slice(8))}</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="tabular mt-1.5 flex justify-between text-sm text-slate-500">
          <span>{formatDate(series[0]!.date, dateFormat)}</span>
          <span>{formatDate(series[series.length - 1]!.date, dateFormat)}</span>
        </div>
      )}
    </div>
  );
}

