import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatPaise, localDateString, MAX_TAB_NAME_LENGTH } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup } from '../../hooks/useGroup.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { AppShell } from '../../components/Layout.js';
import { DateField } from '../../components/DateField.js';
import { Button, Card, EmptyState, ErrorNote, Field, FullPageSpinner, Input } from '../../components/ui.js';
import { createTab, useTabs } from './api.js';
import { tabDates } from './tabDates.js';

export function TabsPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading } = useGroup(groupId);
  const { tabs, loading: tabsLoading, error: loadError } = useTabs(groupId);
  const dateFormat = useDisplayDateFormat();
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(localDateString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading || tabsLoading) return <FullPageSpinner />;
  if (!group || !groupId || !user) return null;
  const isActive = group.status === 'active';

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
    <AppShell title="Tabs" back={`/group/${groupId}`}>
      <p className="text-sm text-pretty text-slate-500">
        A running bill you pay at checkout, like a hotel restaurant. Log each bill as it comes, item by item. When
        you pay, the total is spread over the items and each day’s food, drinks and so on become separate expenses.
      </p>

      <ErrorNote>{loadError?.message ?? error}</ErrorNote>

      {isActive && (
        <Card>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Open a new tab">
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
            <Button type="submit" busy={busy} disabled={!name.trim()} className="w-full">
              Open tab
            </Button>
          </form>
        </Card>
      )}

      {tabs.length === 0 ? (
        <EmptyState title="No tabs yet" body="Open one above and add each bill as it comes." />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {tabs.map((tab) => (
            <li key={tab.id}>
              <Link to={`/group/${groupId}/tabs/${tab.id}`} className="flex min-h-11 items-center gap-3 p-3 hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{tab.name}</span>
                  <span className="block text-xs text-slate-500">
                    {tabDates(tab, dateFormat)} · {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'} ·{' '}
                    {tab.status === 'settled' ? `settled, ${formatPaise(tab.paidPaise ?? 0)}` : 'open'}
                  </span>
                </span>
                <span aria-hidden className="text-slate-400">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
