import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { localDateString, MAX_TAB_NAME_LENGTH, pricedTotal, tabItems } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell, ChevronIcon } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Button, EmptyState, ErrorNote, Field, FullPageSpinner, Heading, Input, rupees } from '../../components/ui.js';
import { GroupNav, MembersLink } from '../group/GroupNav.js';
import { createTab, useTabs } from './api.js';
import { tabDates } from './tabDates.js';

export function TabsPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading } = useGroup(groupId);
  const { members } = useMembers(groupId);
  const { tabs, loading: tabsLoading, error: loadError } = useTabs(groupId);
  const dateFormat = useDisplayDateFormat();
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(localDateString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading || tabsLoading) return <FullPageSpinner />;
  if (!group || !groupId || !user) return null;
  const isActive = group.status === 'active';
  const me = members.find((m) => m.uid === user.uid)?.id ?? null;
  const open = tabs.filter((tab) => tab.status === 'open');
  const settled = tabs.filter((tab) => tab.status !== 'open');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const tabId = await createTab(groupId, name, startDate, user.uid);
      navigate(`/group/${groupId}/tabs/${tabId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <AppShell
      title={group.name}
      back="/"
      members={members}
      me={me}
      action={<MembersLink groupId={groupId} members={members} />}
      nav={<GroupNav groupId={groupId} current="tabs" hasExpenses={Boolean(group.lastExpenseAt)} />}
    >
      <div>
        <h2 className="text-2xl leading-tight font-bold text-balance">Log bills now, pay once at the end.</h2>
        <p className="mt-1.5 text-base text-pretty text-slate-500">
          For a hotel or bar that keeps a running account. Log each bill as it comes, item by item. When you settle,
          what you paid is spread over the items, and each day’s food, drinks and so on become separate expenses.
        </p>
      </div>

      <ErrorNote>{loadError?.message ?? error}</ErrorNote>

      {open.length > 0 && (
        <section className="space-y-2.5">
          <Heading>Open</Heading>
          <ul className="space-y-2">
            {open.map((tab, index) => (
              <li key={tab.id}>
                <Link
                  to={`/group/${groupId}/tabs/${tab.id}`}
                  className="flex items-start gap-3 rounded-xl p-4 transition active:scale-[0.99]"
                  style={{ background: `var(--person-${index % 9})`, color: 'var(--on-person)' }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg leading-snug font-bold break-words">{tab.name}</span>
                    <span className="tabular block text-4xl leading-tight font-extrabold">
                      {rupees(pricedTotal(tabItems(tab.bills).map((e) => e.item)))}
                    </span>
                    <span className="block text-sm">
                      {tabDates(tab, dateFormat)} · {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}, before tax
                    </span>
                  </span>
                  <ChevronIcon className="size-6" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {settled.length > 0 && (
        <section>
          <Heading className="pb-2.5">Settled</Heading>
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {settled.map((tab) => (
              <li key={tab.id}>
                <Link
                  to={`/group/${groupId}/tabs/${tab.id}`}
                  className="flex min-h-[68px] items-center gap-3 py-2 transition active:opacity-70"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold break-words">{tab.name}</span>
                    <span className="block text-sm text-slate-500">
                      {tabDates(tab, dateFormat)} · {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}
                    </span>
                  </span>
                  <span className="tabular text-lg font-bold">{rupees(tab.paidPaise ?? 0)}</span>
                  <ChevronIcon />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isActive ? (
        <form onSubmit={submit} className="space-y-3">
          <Heading>Open a new tab</Heading>
          <div className="grid gap-3 min-[360px]:grid-cols-[minmax(0,1fr)_9.5rem]">
            <Field label="Name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_TAB_NAME_LENGTH}
                placeholder="Lodge restaurant"
                required
              />
            </Field>
            <Field label="Started on">
              <DateField value={startDate} onChange={setStartDate} required />
            </Field>
          </div>
          <Button type="submit" busy={busy} disabled={!name.trim()} className="w-full">
            Open tab
          </Button>
        </form>
      ) : (
        tabs.length === 0 && <EmptyState title="No tabs" body="This group never had a running tab." />
      )}
    </AppShell>
  );
}
