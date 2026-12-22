import type { Expense, SplitEntry } from '@app/shared';

/** What one member has put into the group and taken out of it. */
export interface MemberSides {
  /** Paid for expenses shared with others. */
  paidPaise: number;
  /** Their part of those expenses. */
  sharePaise: number;
  /** Payments they made to other members. */
  sentPaise: number;
  /** Payments other members made to them. */
  receivedPaise: number;
}

type Entry = Pick<Expense<unknown>, 'type' | 'paidBy' | 'amountPaise' | 'deletedAt'> & {
  splits: readonly Pick<SplitEntry, 'memberId' | 'owedPaise'>[];
};

/**
 * The two sides of a member's balance, from every entry in the group. `net` is
 * the balance the server keeps, and it always wins: when the entries do not
 * add up to it (some are not loaded, or it is a moment behind an edit) there
 * is no honest answer yet, so null. Personal expenses are left out; they add
 * the same to both sides.
 */
export function memberSides(entries: readonly Entry[], memberId: string, net: number): MemberSides | null {
  const sides: MemberSides = { paidPaise: 0, sharePaise: 0, sentPaise: 0, receivedPaise: 0 };
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    const paid = entry.paidBy === memberId;
    const owed = entry.splits.find((s) => s.memberId === memberId)?.owedPaise ?? 0;
    if (entry.type === 'settlement') {
      if (paid) sides.sentPaise += entry.amountPaise;
      sides.receivedPaise += owed;
      continue;
    }
    if (paid && owed === entry.amountPaise) continue;
    if (paid) sides.paidPaise += entry.amountPaise;
    sides.sharePaise += owed;
  }
  const { paidPaise, sharePaise, sentPaise, receivedPaise } = sides;
  return paidPaise + sentPaise - sharePaise - receivedPaise === net ? sides : null;
}
