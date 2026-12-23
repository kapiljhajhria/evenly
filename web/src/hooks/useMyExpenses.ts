import { useMemo } from 'react';
import { myExpenses, type MyExpense } from '@app/shared';
import { allExpensesSource, type AllExpensesState } from './useExpenses.js';
import { peek, useLive, watch, type Source } from './live.js';
import type { MyGroup } from './useMyGroups.js';

interface ManyExpenses {
  byGroup: Record<string, AllExpensesState>;
  loading: boolean;
}
const LOADING: ManyExpenses = { byGroup: {}, loading: true };
const NONE: ManyExpenses = { byGroup: {}, loading: false };

/** Every expense of several groups, over the same listeners the groups' own pages use. */
const manyExpensesSource = (groupIds: readonly string[]): Source<ManyExpenses> => ({
  key: `expenses-of/${groupIds.join(',')}`,
  initial: LOADING,
  start: (emit) => {
    const sources = groupIds.map(allExpensesSource);
    const publish = () => {
      const byGroup = Object.fromEntries(sources.map((source, i) => [groupIds[i]!, peek(source)]));
      // All at once: totals that climb group by group look wrong.
      if (Object.values(byGroup).every((state) => !state.loading)) emit({ byGroup, loading: false });
    };
    const stops = sources.map((source) => watch(source, publish));
    publish();
    return () => stops.forEach((stop) => stop());
  },
});

/** What you spent in every group you are in. `missing` counts groups that could not be read. */
export function useMyExpenses(groups: readonly MyGroup[]): { expenses: MyExpense[]; loading: boolean; missing: number } {
  // Sorted, so a group moving up the list does not start everything again.
  const ids = groups.map(({ group }) => group.id).sort();
  const { byGroup, loading } = useLive(ids.length > 0 ? manyExpensesSource(ids) : null, NONE);
  // Groups change with every balance; who you are in them does not.
  const memberships = groups.map(({ group, memberId }) => `${group.id}/${memberId}`).sort().join(',');
  const expenses = useMemo(
    () =>
      memberships === ''
        ? []
        : memberships.split(',').flatMap((membership) => {
            const [groupId, memberId] = membership.split('/') as [string, string];
            return myExpenses(groupId, memberId, byGroup[groupId]?.expenses ?? []);
          }),
    [memberships, byGroup],
  );
  return { expenses, loading, missing: Object.values(byGroup).filter((state) => state.error).length };
}
