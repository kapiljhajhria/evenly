import type { ReactNode } from 'react';
import type { Timestamp } from 'firebase/firestore';
import type { Expense, Member, WithId } from '@app/shared';
import { categoryInfo, formatDate, formatTime, receiptFilePaths, usableParts } from '@app/shared';
import { dayLabel, groupByDay, involvementOf, type Involvement } from './days.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { Link } from 'react-router';
import { Avatar, Button, EmptyState,
} from '../../components/ui.js';
import { SplitBars } from '../../components/SplitBars.js';
import { deleteExpense, expensePermissions } from './api.js';
import { LocationSummary } from './LocationField.js';
import { ReceiptLink } from '../receipt/ReceiptViewer.js';
import { ReceiptRetryButton } from '../receipt/ReceiptSection.js';
import { summarize } from '../receipt/status.js';
import type { CommentsByExpense } from '../../hooks/useExpenses.js';
import { celebrate, useMoments } from '../moments/moments.js';
import { CommentThread } from './CommentThread.js';
import { UnconfirmedNotice } from './UnconfirmedNotice.js';
import { useExpenseTabs } from '../tab/api.js';
import { useMoney } from '../../lib/money.js';

/**
 * The running list, one section per day: a day heading, then that day's
 * entries as rows. Each row leads with who paid and what it was, and says on
 * the right what it means for you: lent, owe, paid, got.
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
  const money = useMoney();
  // Every hook before the early return: the list is empty while the first
  // page loads, and a hook skipped then is React error #310 once it arrives.
  const tabOf = useExpenseTabs(groupId);
    const dateFormat = useDisplayDateFormat();
  const freshId = useMoments((state) => state.freshId);
  if (expenses.length === 0) {
    return <EmptyState title="Nothing here yet" body="Add the first expense and balances start moving." />;
  }

  const nameOf = (memberId: string): string => membersById[memberId]?.name ?? 'Removed member';
  /** "You" for yourself, in sentences like "You paid Bilal". */
  const whoIs = (memberId: string): string => (memberId === myMemberId ? 'You' : nameOf(memberId));
  const members = Object.values(membersById);
  const days = groupByDay(expenses);

  return (
    <div className="space-y-6">
      {days.map((day) => (
        <section key={day.date} aria-label={formatDate(day.date, dateFormat)}>
          <div className="flex items-baseline justify-between gap-3 pb-2">
            <h2 className="text-lg leading-snug font-bold">
              {dayLabel(day.date)}, {formatDate(day.date, dateFormat)}
            </h2>
            {day.spentPaise > 0 && (
              <span className="tabular shrink-0 text-sm text-slate-500">{money(day.spentPaise)} spent</span>
            )}
          </div>
          <ul>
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
                <li key={expense.id} className={`border-t border-slate-200 ${expense.id === freshId ? 'arrive' : ''}`}>
                  <details className="group">
                    <summary
                      className="-mx-2 flex min-h-[66px] cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50 [&::-webkit-details-marker]:hidden"
                    >
                      {isSettlement ? (
                        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-track">
                          <PaymentIcon />
                        </span>
                      ) : (
                        <Avatar id={expense.paidBy} name={payer?.name ?? '?'} photoURL={payer?.photoURL} className="size-10" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-lg leading-tight font-semibold break-words">{title}</p>
                        <p className="text-sm text-slate-500">
                          {isSettlement ? (
                            <>
                              <span className="tabular">{money(expense.amountPaise)}</span>
                              {parts ? ` in ${parts.length} transfers` : ' payment'}
                            </>
                          ) : (
                            <>
                              {whoIs(expense.paidBy)} paid <span className="tabular">{money(expense.amountPaise)}</span>
                            </>
                          )}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 empty:hidden">
                          {unsure && (
                            <Tag>
                              {isSettlement
                                ? `Awaiting ${receiverId === myMemberId ? 'you' : nameOf(receiverId ?? '')}`
                                : 'Not confirmed'}
                            </Tag>
                          )}
                          {(involvement.kind === 'own' || involvement.kind === 'theirs') && (
                            <span className="rounded-md bg-track px-1.5 py-0.5 font-semibold text-slate-700">Personal</span>
                          )}
                          {tab && <Tag>Tab · {tab.name}</Tag>}
                          {category?.value && (
                            <span className="inline-flex items-center gap-1">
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
                          className="-ml-1 size-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden
                        >
                          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </summary>

                    <div className="space-y-4 pt-1 pb-4 sm:pl-13">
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
                        <p className="text-base whitespace-pre-wrap">{expense.note}</p>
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
                              <span className="tabular font-semibold">{money(part.amountPaise)}</span>
                            </li>
                          ))}
                        </ol>
                      )}

                      {!isSettlement && (
                        <SplitBars splits={expense.splits} nameOf={whoIs} />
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

                      <div className="flex items-center gap-2">
                        {canEdit && (
                          <Link
                            to={`/group/${groupId}/expense/${expense.id}?edit=1`}
                            className={ROW_ACTION}
                          >
                            Edit
                          </Link>
                        )}
                        {!canEdit && canCategorize && (
                          <Link
                            to={`/group/${groupId}/expense/${expense.id}`}
                            className={ROW_ACTION}
                          >
                            {category?.value ? 'Change category' : 'Add category'}
                          </Link>
                        )}
                        <Link
                          to={`/group/${groupId}/expense/${expense.id}`}
                          className={ROW_ACTION}
                        >
                          History
                        </Link>
                        {canDelete && (
                          <button
                            type="button"
                            className={`${ROW_ACTION} text-red-600`}
                            onClick={() => {
                              if (
                                confirm(
                                  'Delete this entry? It comes out of the balances straight away. Everyone can still see it, and who deleted it, under Deleted — and it can be restored.',
                                )
                              ) {
                                                                deleteExpense(groupId, expense.id).then(
                                  () =>
                                    celebrate({
                                      scene: 'deleted',
                                      title,
                                      amount: money(expense.amountPaise),
                                      note: 'Deleted, and out of the balances',
                                    }),
                                  (error: Error) => alert(error.message),
                                );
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

/** The actions under an opened entry: small, but a full thumb's height. */
const ROW_ACTION =
  'inline-flex min-h-11 items-center rounded-btn px-3.5 text-sm font-bold ring-1 ring-slate-300 ring-inset transition hover:ring-slate-400';

/** A yellow label: something about this entry to know before trusting it. */
function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="max-w-56 truncate rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-900">{children}</span>
  );
}

const PART_STYLE: Record<Exclude<Involvement['kind'], 'none' | 'theirs'>, { label: string; sign: string; tone: string }> = {
  lent: { label: 'you lent', sign: '+', tone: 'text-emerald-600' },
  owe: { label: 'you owe', sign: '−', tone: 'text-red-600' },
  paid: { label: 'you paid', sign: '', tone: '' },
  received: { label: 'you got', sign: '', tone: 'text-emerald-600' },
  own: { label: 'just you', sign: '', tone: '' },
};

/** Where a tab's expense is changed: in its tab, which re-spreads into it. Exported for the expense page. */
export function FromTabNote({ groupId, tabId, name }: { groupId: string; tabId: string; name: string }) {
  return (
    <Link
      to={`/group/${groupId}/tabs/${tabId}`}
      className="flex min-h-12 items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
    >
      <span className="min-w-0 flex-1 text-pretty">
        From the tab <span className="font-bold">{name}</span>. It changes only there: edit a bill in the tab and this
        updates to match.
      </span>
      <span aria-hidden className="font-bold">Open</span>
    </Link>
  );
}

/** The right-hand column: what this entry means for you. */
function YourPart({ involvement, nameOf }: { involvement: Involvement; nameOf: (memberId: string) => string }) {
  const money = useMoney();
  if (involvement.kind === 'none') {
    return <span className="shrink-0 text-sm text-slate-500">not involved</span>;
  }
  if (involvement.kind === 'theirs') {
    // Someone's personal spend: named, and muted — it moves nothing for you.
    return (
      <div className="max-w-28 shrink-0 text-right text-slate-500">
        <p className="tabular text-xl leading-tight font-bold">{money(involvement.paise)}</p>
        <p className="truncate text-sm leading-tight">just {nameOf(involvement.memberId)}</p>
      </div>
    );
  }
  const { label, sign, tone } = PART_STYLE[involvement.kind];
  return (
    <div className={`shrink-0 text-right ${tone}`}>
      <p className="tabular text-xl leading-tight font-bold">
        {sign}
        {money(involvement.paise)}
      </p>
      <p className="text-sm leading-tight">{label}</p>
    </div>
  );
}

const ICONS = {
  comment: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z',
  note: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4',
  pin: 'M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h3',
} as const;

/** One-stroke icons for the row's meta line, same weight as the rest of the app. */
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
