import { Link } from 'react-router';
import { pricedTotal, tabItems } from '@app/shared';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { useTabs } from './api.js';
import { tabDates } from './tabDates.js';
import { useMoney } from '../../lib/money.js';

/**
 * Running tabs, near the top of the group page: on a phone the page is one
 * long column, and a tab gets a bill or two every day.
 */
export function OpenTabsStrip({ groupId }: { groupId: string }) {
  const money = useMoney();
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
            className="flex min-h-12 items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-amber-900 transition hover:brightness-97"
          >
            <span className="min-w-0 flex-1 text-base leading-snug">
              <span className="font-bold break-words">{tab.name} tab is open.</span>{' '}
              <span className="tabular whitespace-nowrap">{money(pricedTotal(tabItems(tab.bills).map((e) => e.item)))} so far</span>
              <span className="block text-sm">
                {tabDates(tab, dateFormat)} · {tab.bills.length} {tab.bills.length === 1 ? 'bill' : 'bills'}
              </span>
            </span>
            <span className="shrink-0 text-base font-bold">Add bill</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
