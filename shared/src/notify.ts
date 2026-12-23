import type { SplitEntry } from './types.js';
import { groupCurrency } from './currency.js';
import { moneyIn } from './money.js';
import { UNUSED_CLOSE_DAYS } from './lifecycle.js';

/**
 * Who gets a push notification for a group event, and what it says. Pure,
 * shared, tested; the Cloud Functions only gather the inputs and send.
 *
 * Only people the event involves are notified — never the whole group — and
 * never the person who caused it.
 */

export const NOTIFICATION_KINDS = ['expenses', 'payments', 'confirmations', 'deletions', 'comments', 'groups', 'digest'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];



export interface OutgoingNotification {
    uid: string;
  kind: NotificationKind;
  /** The group it is about, so it can be muted on its own. */
  groupId: string;
  groupName: string;
  title: string;
  body: string;
  /** Path inside the app. */
  url: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag: string;
}

interface ExpenseFacts {
  id: string;
  type: 'expense' | 'settlement';
  description: string;
  amountPaise: number;
  paidBy: string;
  splits: SplitEntry[];
  unconfirmed?: boolean;
}

export interface GroupFacts {
  groupId: string;
  groupName: string;
  /** The group's; rupees when absent. */
  currency?: string;
  /** memberId → claimed uid (null = nobody has claimed that slot). */
  uidOf: Record<string, string | null>;
  /** memberId → slot name. */
  nameOf: Record<string, string>;
}

const COMMENT_PREVIEW = 100;

const about = ({ groupId, groupName }: GroupFacts) => ({ groupId, groupName });

const memberOfUid = (group: GroupFacts, uid: string): string | undefined =>
  Object.keys(group.uidOf).find((memberId) => group.uidOf[memberId] === uid);

const nameOfUid = (group: GroupFacts, uid: string): string => {
  const memberId = memberOfUid(group, uid);
  return (memberId && group.nameOf[memberId]) || 'Someone';
};

const memberName = (group: GroupFacts, memberId: string): string => group.nameOf[memberId] ?? 'someone';

/** Claimed uids of everyone the expense involves: the payer and every split. */
export function involvedUids(group: GroupFacts, expense: Pick<ExpenseFacts, 'paidBy' | 'splits'>): string[] {
  const memberIds = new Set([expense.paidBy, ...expense.splits.map((s) => s.memberId)]);
  const uids = [...memberIds].map((memberId) => group.uidOf[memberId]).filter((uid): uid is string => Boolean(uid));
  return [...new Set(uids)];
}

const expenseUrl = (group: GroupFacts, expenseId: string) => `/group/${group.groupId}/expense/${expenseId}`;

/** Someone added an expense or recorded a payment. */
export function notificationsForCreate(group: GroupFacts, expense: ExpenseFacts, actorUid: string): OutgoingNotification[] {
  const money = moneyIn(groupCurrency(group));
  const actor = nameOfUid(group, actorUid);
  const actorMember = memberOfUid(group, actorUid);
  const url = expenseUrl(group, expense.id);
  const tag = `expense:${expense.id}`;
  const out: OutgoingNotification[] = [];

  for (const uid of involvedUids(group, expense)) {
    if (uid === actorUid) continue;
    const me = memberOfUid(group, uid);

    if (expense.type === 'settlement') {
      const receiver = expense.splits[0]?.memberId ?? '';
      const payer = memberName(group, expense.paidBy);
      const recordedBy = actorMember === expense.paidBy ? '' : ` (recorded by ${actor})`;
      const amount = money.full(expense.amountPaise);
      const body =
        receiver === me
          ? expense.unconfirmed
            ? `${payer} says they paid you ${amount}${recordedBy} — tap Got it once it has arrived`
            : `${payer} paid you ${amount}${recordedBy}`
          : actorMember === receiver
            ? `${actor} recorded receiving ${amount} from you`
            : `${actor} recorded that you paid ${memberName(group, receiver)} ${amount}`;
      out.push({ uid, kind: 'payments', ...about(group), title: group.groupName, body, url, tag });
      continue;
    }

    // A guessed payer gets asked to check, rather than a plain "added".
    if (expense.unconfirmed && expense.paidBy === me) {
      out.push({
        uid,
        kind: 'confirmations',
        ...about(group),
        title: group.groupName,
        body: `${actor} thinks you paid for ${expense.description} (${money.full(expense.amountPaise)}) — please check and confirm`,
        url,
        tag,
      });
      continue;
    }

    const share = expense.splits.find((s) => s.memberId === me);
    out.push({
      uid,
      kind: 'expenses',
      ...about(group),
      title: group.groupName,
      body:
        `${actor} added ${expense.description} · ${money.full(expense.amountPaise)}` +
        (share ? ` · your share ${money.full(share.owedPaise)}` : '') +
        (expense.unconfirmed ? ' · not confirmed yet' : ''),
      url,
      tag,
    });
  }
  return out;
}

/** Someone other than the receiver changed a payment's amount, so the receiver has to confirm it again. */
export function notificationsForPaymentEdit(
  group: GroupFacts,
  payment: { id: string; receiverId: string; wasPaise: number; amountPaise: number },
  actorUid: string,
): OutgoingNotification[] {
  const money = moneyIn(groupCurrency(group));
  const uid = group.uidOf[payment.receiverId];
  if (!uid || uid === actorUid) return [];
  return [
    {
      uid,
      kind: 'payments',
      ...about(group),
      title: group.groupName,
      body: `${nameOfUid(group, actorUid)} changed a payment to you from ${money.full(payment.wasPaise)} to ${money.full(payment.amountPaise)} — tap Got it once it has all arrived`,
      url: expenseUrl(group, payment.id),
      tag: `expense:${payment.id}`,
    },
  ];
}

/** Someone soft-deleted an expense or payment. */
export function notificationsForDelete(group: GroupFacts, expense: ExpenseFacts, actorUid: string): OutgoingNotification[] {
  const money = moneyIn(groupCurrency(group));
  const actor = nameOfUid(group, actorUid);
  const what =
    expense.type === 'settlement'
      ? `the payment from ${memberName(group, expense.paidBy)} to ${memberName(group, expense.splits[0]?.memberId ?? '')}`
      : expense.description;
  return involvedUids(group, expense)
    .filter((uid) => uid !== actorUid)
    .map((uid) => ({
      uid,
      kind: 'deletions' as const,
      ...about(group),
      title: group.groupName,
      body: `${actor} deleted ${what} (${money.full(expense.amountPaise)}) — it no longer counts`,
      url: `/group/${group.groupId}/deleted`,
      tag: `deleted:${expense.id}`,
    }));
}

/** A new comment: everyone the expense involves, plus anyone already in the thread. */
export function notificationsForComment(
  group: GroupFacts,
  expense: ExpenseFacts,
  comment: { uid: string; text: string },
  earlierCommenterUids: string[],
): OutgoingNotification[] {
  const author = nameOfUid(group, comment.uid);
  const text = comment.text.length > COMMENT_PREVIEW ? `${comment.text.slice(0, COMMENT_PREVIEW - 1)}…` : comment.text;
  const title =
    expense.type === 'settlement'
      ? `${group.groupName} · payment`
      : `${group.groupName} · ${expense.description}`;
  const recipients = new Set([...involvedUids(group, expense), ...earlierCommenterUids]);
  recipients.delete(comment.uid);
  return [...recipients].map((uid) => ({
    uid,
    kind: 'comments' as const,
      ...about(group),
    title,
    body: `${author}: ${text}`,
    url: expenseUrl(group, expense.id),
    tag: `comments:${expense.id}`,
  }));
}

export type GroupLifecycleEvent =
  | 'closing-soon'
  | 'auto-closed'
  | 'closing-soon-unused'
  | 'auto-closed-unused'
  | 'closed'
  | 'reopened';

/**
 * Closing and reopening concern everyone in the group, so — unlike expense
 * events — every claimed member hears about them, except whoever did it.
 * No dates in the text: the server's clock and timezone are not the reader's.
 */
export function notificationsForGroup(
  group: GroupFacts,
  event: GroupLifecycleEvent,
  actorUid: string | null,
): OutgoingNotification[] {
  const actor = actorUid ? nameOfUid(group, actorUid) : '';
  const body = {
    'closing-soon': 'Everyone is settled up, so this group closes automatically tomorrow. Add anything missing before then.',
    'auto-closed': 'Closed automatically — everyone was settled up for a week. It is read-only now.',
    'closing-soon-unused': `Nothing has been added in ${UNUSED_CLOSE_DAYS} days, so this group closes automatically tomorrow. Add an expense to keep it open.`,
    'auto-closed-unused': `Closed automatically — no expenses in ${UNUSED_CLOSE_DAYS} days. The creator can reopen it.`,
    closed: `${actor} closed the group — everyone is settled up. It is read-only now.`,
    reopened: `${actor} reopened the group, so expenses can be added again.`,
  }[event];
  const uids = [...new Set(Object.values(group.uidOf).filter((uid): uid is string => Boolean(uid)))];
  return uids
    .filter((uid) => uid !== actorUid)
    .map((uid) => ({
      uid,
      kind: 'groups' as const,
      ...about(group),
      title: group.groupName,
      body,
      url: `/group/${group.groupId}`,
      tag: `group:${group.groupId}`,
    }));
}

/**
 * Monday's one-liner per active group with new expenses: how many, how
 * much, and where this person stands. Nothing when nothing was added.
 */
export function notificationsForDigest(
  group: GroupFacts,
  week: { expenseCount: number; spentPaise: number; balances: Record<string, number> },
): OutgoingNotification[] {
  const money = moneyIn(groupCurrency(group));
  if (week.expenseCount === 0) return [];
  const out: OutgoingNotification[] = [];
  for (const [memberId, uid] of Object.entries(group.uidOf)) {
    if (!uid) continue;
    const net = week.balances[memberId] ?? 0;
    const standing = net > 0 ? `you are owed ${money.full(net)}` : net < 0 ? `you owe ${money.full(-net)}` : 'you are all square';
    out.push({
      uid,
      kind: 'digest',
      ...about(group),
      title: group.groupName,
      body: `${week.expenseCount === 1 ? '1 expense' : `${week.expenseCount} expenses`} added this week · ${money.full(week.spentPaise)} · ${standing}`,
      url: `/group/${group.groupId}`,
      tag: `digest:${group.groupId}`,
    });
  }
  return out;
}
