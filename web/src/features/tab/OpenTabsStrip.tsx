import { Link } from 'react-router';
import { formatPaise, pricedTotal, tabItems } from '@app/shared';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { useTabs } from './api.js';
import { tabDates } from './tabDates.js';

/**
 * Running tabs, near the top of the group page: on a phone the page is one
 * long column, and a tab gets a bill or two every day.
 */
export function OpenTabsStrip({ groupId }: { groupId: string }) {
  const { tabs } = useTabs(groupId);
  const dateFormat = useDisplayDateFormat();
  const open = tabs.filter((tab) => tab.status === 'open');
  if (open.length === 0) return null;
  return (
    <ul className="space-y-2">
      {open.map((tab) => (
        <li key={tab.id}>
          <Link
            to={`/group/${groupId}/tabs/${tab.id}`}
            className="flex min-h-11 items-center gap-3 rounded-2xl bg-accent-100 px-4 py-3 ring-1 ring-accent-200 transition hover:ring-accent-300"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium tracking-wide text-slate-600 uppercase">Running tab</span>
              <span className="block truncate font-semibold">{tab.name}</span>
              <span className="block text-xs text-slate-600">
                {tabDates(tab, dateFormat)} · {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}
              </span>
            </span>
            <span className="tabular font-semibold">{formatPaise(pricedTotal(tabItems(tab.bills).map((e) => e.item)))}</span>
            <span className="text-sm font-medium text-brand-700">Add bill ›</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
