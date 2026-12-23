import { categoryInfo, tabBreakdown, tabItems, tabRepeats, type Money, type TabRepeat } from '@app/shared';
import { Card, Heading } from '../../components/ui.js';
import type { TabWithId } from './api.js';
import { categoryColor, categoryTotals } from './tabCategories.js';
import { useMoney } from '../../lib/money.js';

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * Everything ordered more than once on this tab, the most ordered first. Open:
 * at the prices on the bills. Settled: what each really came to, tax included.
 */
export function OrderedView({ tab }: { tab: TabWithId }) {
  const money = useMoney();
  const shares = tab.status === 'settled' && tab.paidPaise !== null ? tabBreakdown(tab.bills, tab.paidPaise).shares : null;
  const repeats = tabRepeats(tab.bills, shares);
  if (repeats.length === 0) {
    return (
      <Card>
        <Heading>Most ordered</Heading>
        <p className="text-sm text-pretty text-slate-500">
          Nothing has been ordered twice {tab.status === 'open' ? 'yet. Once something is, it shows up here.' : 'on this tab.'}
        </p>
      </Card>
    );
  }

  const colors = new Map(
    categoryTotals(tabItems(tab.bills).map((e) => e.item)).map(([category], index) => [category, categoryColor(index)]),
  );
  const most = repeats[0]!.qty;
  const total = repeats.reduce((sum, r) => sum + r.amountPaise, 0);

  return (
    <Card className="space-y-2">
      <div>
        <Heading aside={money(total)}>Most ordered</Heading>
        <p className="text-sm text-pretty text-slate-500">
          {count(repeats.length, 'item')} ordered more than once.{' '}
          {shares ? 'Amounts are what you paid, with each item’s share of tax and charges.' : 'Amounts are before tax.'}
        </p>
      </div>
      <ol className="divide-y divide-slate-200 border-t border-slate-200">
        {repeats.map((r) => (
          <li key={r.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 py-3">
            <span className="tabular min-w-10 text-2xl leading-none font-extrabold">
              {r.qty}
              <span className="text-base font-bold text-slate-500">×</span>
            </span>
            <span className="min-w-0">
              <span className="block text-base leading-tight font-semibold break-words">{r.name}</span>
              <span className="mt-0.5 block text-sm text-pretty text-slate-500">{details(r, shares !== null, money)}</span>
            </span>
            <span className="tabular text-lg leading-tight font-bold">
              {r.amountPaise > 0 ? money(r.amountPaise) : <span className="text-sm font-medium text-slate-500">No price</span>}
            </span>
            <span aria-hidden className="col-span-3 mt-2.5 h-2.5 overflow-hidden rounded-[5px] bg-track">
              <span
                className="block h-full rounded-[5px]"
                style={{ width: `${Math.max(4, (r.qty / most) * 100)}%`, background: colors.get(r.category) ?? 'var(--color-slate-400)' }}
              />
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** "Drinks · ₹220 each · 2 bills over 2 days" */
function details(r: TabRepeat, settled: boolean, money: Money): string {
  const parts = [categoryInfo(r.category).label];
  if (r.minUnitPaise !== null && r.maxUnitPaise !== null) {
    const each = r.minUnitPaise === r.maxUnitPaise ? money(r.minUnitPaise) : `${money(r.minUnitPaise)} to ${money(r.maxUnitPaise)}`;
    parts.push(`${each} each${settled ? ' on the bill' : ''}`);
  }
  parts.push(r.days > 1 ? `${count(r.bills, 'bill')} over ${r.days} days` : count(r.bills, 'bill'));
  // Settled, an unpriced order has its share of what was paid, so nothing is missing from the amount.
  if (!settled && r.unpricedQty > 0 && r.unpricedQty < r.qty) parts.push(`${r.unpricedQty} without a price`);
  return parts.join(' · ');
}
