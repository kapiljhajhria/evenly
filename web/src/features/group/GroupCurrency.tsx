import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { groupCurrency } from '@app/shared';
import { FullPageSpinner } from '../../components/ui.js';
import { useGroup } from '../../hooks/useGroup.js';
import { CurrencyProvider } from '../../lib/money.js';

/** Around every page of a group. Waits for the group, so no amount is first shown in the wrong currency. */
export function GroupCurrency({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { group, loading } = useGroup(id);
  if (loading && navigator.onLine) return <FullPageSpinner />;
  return <CurrencyProvider currency={groupCurrency(group)}>{children}</CurrencyProvider>;
}
