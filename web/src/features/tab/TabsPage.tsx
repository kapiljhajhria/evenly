import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatPaise, MAX_TAB_NAME_LENGTH } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup } from '../../hooks/useGroup.js';
import { AppShell } from '../../components/Layout.js';
import { Button, Card, EmptyState, ErrorNote, Field, FullPageSpinner, Input } from '../../components/ui.js';
import { createTab, useTabs } from './api.js';

export function TabsPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading } = useGroup(groupId);
  const { tabs, loading: tabsLoading, error: loadError } = useTabs(groupId);
  const [name, setName] = useState('');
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
      const tabId = await createTab(groupId, name, user.uid);
      navigate(`/group/${groupId}/tabs/${tabId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <AppShell title="Tabs" back={`/group/${groupId}`}>
      <p className="text-sm text-pretty text-slate-500">
        A running bill you pay at the end, like a hostel restaurant. Log what you had each day, with the price if
        you know it. When you pay, the total is spread over the days and each day becomes an expense.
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
                placeholder="Dorm restaurant"
                required
              />
            </Field>
            <Button type="submit" busy={busy} disabled={!name.trim()} className="w-full">
              Open tab
            </Button>
          </form>
        </Card>
      )}

      {tabs.length === 0 ? (
        <EmptyState title="No tabs yet" body="Open one above and add each day as you go." />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {tabs.map((tab) => (
            <li key={tab.id}>
              <Link to={`/group/${groupId}/tabs/${tab.id}`} className="flex items-center gap-3 p-3 hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{tab.name}</span>
                  <span className="block text-xs text-slate-500">
                    {tab.days.length} {tab.days.length === 1 ? 'day' : 'days'} ·{' '}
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
