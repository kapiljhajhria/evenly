import type { DefaultSplit, SplitType } from '@app/shared';
import { restoreSplit, type LastSplit } from './lastSplit.js';

export interface StartingSplit {
  splitType: SplitType;
  splitValue: Record<string, number>;
}

/**
 * A group's usual portions, for today's members. Someone left out is stored
 * as 0 rather than missing, so a member who joined after the default was set
 * is in for one portion instead of quietly paying nothing.
 */
export function defaultSplitValue(
  defaults: DefaultSplit | null | undefined,
  memberIds: readonly string[],
): Record<string, number> | null {
  if (!defaults || !Array.isArray(defaults.entries) || defaults.entries.length === 0) return null;
  const portions = new Map(defaults.entries.map((entry) => [entry.memberId, entry.portions]));
  const value = Object.fromEntries(
    memberIds
      .map((id) => [id, portions.get(id) ?? 1] as const)
      .filter(([, count]) => Number.isInteger(count) && count > 0),
  );
  return Object.keys(value).length > 0 ? value : null;
}

/** What to store for these portions; null when it is just everyone, equally. */
export function defaultSplitFrom(value: Record<string, number>, memberIds: readonly string[]): DefaultSplit | null {
  const entries = memberIds.map((memberId) => ({ memberId, portions: value[memberId] ?? 0 }));
  if (entries.every((entry) => entry.portions === 1)) return null;
  return { type: 'portions', entries };
}

/**
 * How a new expense starts: the group's own default if it has one, else the
 * way you split last time here (unless you turned that off), else equally.
 */
export function startingSplit({
  defaults,
  last,
  memberIds,
}: {
  defaults: DefaultSplit | null | undefined;
  last: LastSplit | null;
  memberIds: string[];
}): StartingSplit | null {
  const usual = defaultSplitValue(defaults, memberIds);
  if (usual) return { splitType: 'portions', splitValue: usual };
  return last ? restoreSplit(last, memberIds) : null;
}
