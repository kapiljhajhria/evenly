import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { groupCurrency } from '@app/shared';
import { AppShell } from '../../components/Layout.js';
import { Button, EmptyState, FullPageSpinner } from '../../components/ui.js';
import { useGroup } from '../../hooks/useGroup.js';
import { CurrencyProvider } from '../../lib/money.js';

/** Around every page of a group. Waits for the group, so no amount is first shown in the wrong currency. */
export function GroupCurrency({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { group, loading } = useGroup(id);
  if (loading && navigator.onLine) return <FullPageSpinner />;
  // An old notification or link can lead to a group that is gone.
  if (!group && navigator.onLine)
    return (
      <AppShell title="Group" back="/">
        <EmptyState
          title="This group can’t be opened"
          body="It may have been deleted, or you’re no longer in it. If your connection is poor, try again."
          action={<Button onClick={() => window.location.reload()}>Try again</Button>}
        />
      </AppShell>
    );
  return <CurrencyProvider currency={groupCurrency(group)}>{children}</CurrencyProvider>;
}
