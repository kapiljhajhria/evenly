import type { Timestamp } from 'firebase/firestore';
import type { Expense, Member, WithId } from '@app/shared';
import { categoryInfo, formatDate, formatPaise, formatTime, receiptFilePaths, usableParts } from '@app/shared';
import { dayLabel, groupByDay, involvementOf, type Involvement } from './days.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { Link } from 'react-router';
import { Avatar, Button, EmptyState } from '../../components/ui.js';
import { deleteExpense, expensePermissions } from './api.js';
import { LocationSummary } from './LocationField.js';
import { ReceiptLink } from '../receipt/ReceiptViewer.js';
import { ReceiptRetryButton } from '../receipt/ReceiptSection.js';
import { summarize } from '../receipt/status.js';
import type { CommentsByExpense } from '../../hooks/useExpenses.js';
import { CommentThread } from './CommentThread.js';
import { UnconfirmedNotice } from './UnconfirmedNotice.js';
import { useExpenseTabs } from '../tab/api.js';

/**
 * The running list, one section per day — a large day heading, then that
 * day's entries as cards. Each card leads with what it was and who paid,
 * and says on the right what it means for you: lent, owe, paid, got.
 */

export function ExpenseList({
  groupId,
  expenses,
  membersById,
  myMemberId,
  uid,
  groupCreatedBy,
  groupActive,
  hasMore,
  onLoadMore,
  comments,
}: {
  groupId: string;
  expenses: WithId<Expense<Timestamp>>[];
  membersById: Record<string, WithId<Member<Timestamp>>>;
  myMemberId: string | null;
  uid: string | undefined;
  groupCreatedBy: string;
  groupActive: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  comments: CommentsByExpense;
}) {
  // Every hook before the early return: the list is empty while the first
  // page loads, and a hook skipped then is React error #310 once it arrives.
  const tabOf = useExpenseTabs(groupId);
  const dateFormat = useDisplayDateFormat();
  if (expenses.length === 0) {
    return <EmptyState title="Nothing here yet" body="Add the first expense and balances start moving." />;
  }

  const nameOf = (memberId: string): string => membersById[memberId]?.name ?? 'Removed member';
  /** "You" for yourself, in sentences like "You paid Bilal". */
  const whoIs = (memberId: string): string => (memberId === myMemberId ? 'You' : nameOf(memberId));
  const members = Object.values(membersById);
  const days = groupByDay(expenses);

  return (
    <div className="space-y-4">
      {days.map((day) => (
        <section key={day.date} aria-label={formatDate(day.date, dateFormat)} className="space-y-2">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h3 className="text-xl font-semibold text-slate-900">
              {formatDate(day.date, dateFormat)}
              <span className="ml-2 font-sans text-sm font-medium tracking-normal text-slate-400">{dayLabel(day.date)}</span>
            </h3>
            {day.spentPaise > 0 && (
              <span className="tabular shrink-0 text-xs text-slate-400">{formatPaise(day.spentPaise)} spent</span>
            )}
          </div>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(60_40_10/0.04)] ring-1 ring-slate-200">
            {day.items.map((expense) => {
              const payer = membersById[expense.paidBy];
              const tab = tabOf(expense);
              const involvement = involvementOf(expense, myMemberId);
              const time = formatTime(expense.time);
              const { canEdit, canCategorize, canDelete, canManageReceipt, canConfirm } = expensePermissions({
                expense,
                payerUid: payer?.uid,
                receiverUid:
                  expense.type === 'settlement' ? (membersById[expense.splits[0]?.memberId ?? '']?.uid ?? null) : null,
                uid,
                groupCreatedBy,
                groupActive,
                tab,
              });
              const isSettlement = expense.type === 'settlement';
              const receipt = summarize(expense);
              const files = receiptFilePaths(expense);
              const parts = usableParts(expense);
              const thread = comments[expense.id] ?? [];
              const unsure = expense.unconfirmed === true;
              const category = isSettlement ? null : categoryInfo(expense.category);
              const receiverId = isSettlement ? (expense.splits[0]?.memberId ?? '') : null;
              const title = isSettlement
                ? `${whoIs(expense.paidBy)} paid ${receiverId === myMemberId ? 'you' : nameOf(receiverId ?? '')}`
                : expense.description;
              const hasDetail =
                Boolean(expense.note) ||
                Boolean(expense.location) ||
                files.length > 0 ||
                parts !== null ||
                thread.length > 0 ||
                groupActive ||
                canEdit ||
                canDelete ||
                !isSettlement;

              return (
                <li key={expense.id} className={unsure ? 'border-l-4 border-amber-400 bg-amber-50/70' : ''}>
                  <details className="group">
                    <summary
                      className={`flex cursor-pointer list-none items-start gap-3 p-3 transition sm:px-4 ${
                        unsure ? 'hover:bg-amber-100/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      {isSettlement ? (
                        <span
                          className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100"
                          aria-hidden
                        >
                          <PaymentIcon />
                        </span>
                      ) : (
                        <Avatar name={payer?.name ?? '?'} photoURL={payer?.photoURL} className="size-10" />
                      )}
                      <div className="min-w-0 flex-1">
                        {unsure && (
                          <span className="mb-0.5 inline-block rounded-full bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Not confirmed
                          </span>
                        )}
                        <p className="truncate font-semibold text-slate-900">{title}</p>
                        <p className="truncate text-sm text-slate-500">
                          {isSettlement ? (
                            <>
                              <span className="tabular">{formatPaise(expense.amountPaise)}</span>
                              {parts ? ` in ${parts.length} transfers` : ' payment'}
                            </>
                          ) : (
                            <>
                              {whoIs(expense.paidBy)} paid <span className="tabular">{formatPaise(expense.amountPaise)}</span>
                            </>
                          )}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-400">
                          {(involvement.kind === 'own' || involvement.kind === 'theirs') && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 font-medium text-slate-600">
                              <span aria-hidden>👤</span> Personal
                            </span>
                          )}
                          {tab && (
                            <span className="inline-flex max-w-[14rem] items-center gap-1 rounded-full bg-accent-100 px-1.5 font-medium text-slate-700 ring-1 ring-accent-200">
                              <span aria-hidden>🧾</span>
                              <span className="truncate">Tab · {tab.name}</span>
                            </span>
                          )}
                          {category?.value && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <span aria-hidden>{category.emoji}</span>
                              {category.label}
                            </span>
                          )}
                          {time && <span>{time}</span>}
                          {thread.length > 0 && (
                            <span className="inline-flex items-center gap-0.5" aria-label={`${thread.length} comments`}>
                              <MetaIcon d={ICONS.comment} /> {thread.length}
                            </span>
                          )}
                          {expense.note && <MetaIcon d={ICONS.note} label="has a note" />}
                          {expense.location && <MetaIcon d={ICONS.pin} label="has a location" />}
                          {receipt.files > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5"
                              aria-label={receipt.files === 1 ? 'has a receipt' : `${receipt.files} receipts`}
                            >
                              <MetaIcon d={ICONS.receipt} />
                              {receipt.files > 1 ? ` ${receipt.files}` : ''}
                            </span>
                          )}
                          {receipt.attention > 0 && (
                            <span className="text-amber-600">
                              {receipt.attention === 1 ? 'receipt' : `${receipt.attention} receipts`} failed to upload
                            </span>
                          )}
                          {receipt.uploading > 0 && receipt.attention === 0 && (
                            <span>uploading {receipt.uploading === 1 ? 'receipt' : `${receipt.uploading} receipts`}</span>
                          )}
                        </p>
                      </div>
                      <YourPart involvement={involvement} nameOf={nameOf} />
                      {hasDetail && (
                        <svg
                          viewBox="0 0 24 24"
                          className="mt-1 size-4 shrink-0 text-slate-300 transition group-open:rotate-180"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden
                        >
                          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </summary>

                    <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-3 py-3 pl-15 sm:pr-4 sm:pl-16">
                      {unsure && (
                        <UnconfirmedNotice
                          groupId={groupId}
                          expenseId={expense.id}
                          canConfirm={canConfirm}
                          recorderName={members.find((m) => m.uid === expense.createdBy)?.name ?? 'whoever added it'}
                          recordedByMe={expense.createdBy === uid}
                          payment={
                            isSettlement
                              ? {
                                  payerName: whoIs(expense.paidBy),
                                  receiverName: nameOf(receiverId ?? ''),
                                  amIPayer: expense.paidBy === myMemberId,
                                  amIReceiver: receiverId === myMemberId,
                                }
                              : null
                          }
                        />
                      )}

                      {tab && <FromTabNote groupId={groupId} tabId={tab.id} name={tab.name} />}

                      {expense.note && (
                        <p className="text-sm whitespace-pre-wrap text-slate-600">{expense.note}</p>
                      )}

                      {(expense.location || files.length > 0) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                          {expense.location && <LocationSummary location={expense.location} />}
                          <ReceiptLink paths={files} />
                        </div>
                      )}

                      {receipt.attention > 0 && canManageReceipt && (
                        <p className="text-xs text-amber-700">
                          {receipt.attention === 1 ? 'A receipt' : `${receipt.attention} receipts`} did not upload.{' '}
                          <ReceiptRetryButton groupId={groupId} expense={expense} />
                        </p>
                      )}

                      {parts && (
                        <ol className="space-y-1 text-sm">
                          {parts.map((part, index) => (
                            <li key={index} className="flex justify-between gap-3">
                              <span className="min-w-0 truncate text-slate-500">
                                <span className="tabular mr-2 text-slate-400">{index + 1}.</span>
                                {part.note ?? 'Transfer'}
                              </span>
                              <span className="tabular text-slate-600">{formatPaise(part.amountPaise)}</span>
                            </li>
                          ))}
                        </ol>
                      )}

                      {!isSettlement && (
                        <ul className="space-y-1 text-sm">
                          {expense.splits.map((split) => (
                            <li key={split.memberId} className="flex justify-between gap-3">
                              <span className="truncate text-slate-500">{nameOf(split.memberId)}</span>
                              <span className="tabular text-slate-600">{formatPaise(split.owedPaise)}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <CommentThread
                        groupId={groupId}
                        expenseId={expense.id}
                        comments={thread}
                        members={members}
                        uid={uid}
                        isCreator={groupCreatedBy === uid}
                        groupActive={groupActive}
                      />

                      <div className="flex items-center gap-4 text-xs">
                        {canEdit && (
                          <Link
                            to={`/group/${groupId}/expense/${expense.id}?edit=1`}
                            className="font-medium text-brand-600 hover:underline"
                          >
                            Edit
                          </Link>
                        )}
                        {!canEdit && canCategorize && (
                          <Link
                            to={`/group/${groupId}/expense/${expense.id}`}
                            className="font-medium text-brand-600 hover:underline"
                          >
                            {category?.value ? 'Change category' : 'Add category'}
                          </Link>
                        )}
                        <Link
                          to={`/group/${groupId}/expense/${expense.id}`}
                          className="text-slate-400 underline underline-offset-2 hover:text-slate-600"
                        >
                          History
                        </Link>
                        {canDelete && (
                          <button
                            type="button"
                            className="text-slate-400 underline underline-offset-2 hover:text-red-600"
                            onClick={() => {
                              if (
                                confirm(
                                  'Delete this entry? It comes out of the balances straight away. Everyone can still see it, and who deleted it, under Deleted — and it can be restored.',
                                )
                              ) {
                                deleteExpense(groupId, expense.id).catch((error: Error) => alert(error.message));
                              }
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {hasMore && (
        <Button variant="secondary" className="w-full" onClick={onLoadMore}>
          Load older
        </Button>
      )}
    </div>
  );
}

const PART_STYLE: Record<Exclude<Involvement['kind'], 'none' | 'theirs'>, { label: string; tone: string }> = {
  lent: { label: 'you lent', tone: 'text-emerald-600' },
  owe: { label: 'you owe', tone: 'text-orange-600' },
  paid: { label: 'you paid', tone: 'text-slate-700' },
  received: { label: 'you got', tone: 'text-emerald-600' },
  own: { label: 'just you', tone: 'text-slate-700' },
};

/** Where a tab's expense is changed: in its tab, which re-spreads into it. Exported for the expense page. */
export function FromTabNote({ groupId, tabId, name }: { groupId: string; tabId: string; name: string }) {
  return (
    <Link
      to={`/group/${groupId}/tabs/${tabId}`}
      className="flex items-center gap-2 rounded-xl bg-accent-100/70 px-3 py-2 text-sm text-slate-700 ring-1 ring-accent-200 hover:ring-accent-300"
    >
      <span className="min-w-0 flex-1 text-pretty">
        From the tab <span className="font-medium">{name}</span>. It changes only there: edit a bill in the tab and
        this updates to match.
      </span>
      <span aria-hidden className="font-medium text-brand-700">
        Open ›
      </span>
    </Link>
  );
}

/** The right-hand column: what this entry means for you. */
function YourPart({ involvement, nameOf }: { involvement: Involvement; nameOf: (memberId: string) => string }) {
  if (involvement.kind === 'none') {
    return <span className="shrink-0 self-center text-xs text-slate-400">not involved</span>;
  }
  if (involvement.kind === 'theirs') {
    // Someone's personal spend: named, and muted — it moves nothing for you.
    return (
      <div className="max-w-28 shrink-0 text-right text-slate-400">
        <p className="truncate text-xs">just {nameOf(involvement.memberId)}</p>
        <p className="tabular font-display text-[1.05rem] font-semibold">{formatPaise(involvement.paise)}</p>
      </div>
    );
  }
  const { label, tone } = PART_STYLE[involvement.kind];
  return (
    <div className={`shrink-0 text-right ${tone}`}>
      <p className="text-xs">{label}</p>
      <p className="tabular font-display text-[1.05rem] font-semibold">{formatPaise(involvement.paise)}</p>
    </div>
  );
}

const ICONS = {
  comment: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z',
  note: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4',
  pin: 'M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h3',
} as const;

/** One-stroke icons for the card's meta row, same weight as the rest of the app. */
function MetaIcon({ d, label }: { d: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={d} />
    </svg>
  );
}

function PaymentIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 8h14m0 0-3.5-3.5M18 8l-3.5 3.5M20 16H6m0 0 3.5-3.5M6 16l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
