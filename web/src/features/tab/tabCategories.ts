import type { TabItem } from '@app/shared';

/** What each category's known prices add up to, the largest first. */
export function categoryTotals(items: readonly TabItem[]): [string, number][] {
  const totals = new Map<string, number>();
  for (const item of items) totals.set(item.category, (totals.get(item.category) ?? 0) + (item.pricePaise ?? 0));
  return [...totals].filter(([, paise]) => paise > 0).sort((a, b) => b[1] - a[1]);
}

/** A category's colour on one tab, by its place in categoryTotals. */
export const categoryColor = (index: number) => `var(--person-${(index + 2) % 9})`;
