import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Expense, Member, SplitType, WithId } from '@app/shared';
import type { Timestamp } from 'firebase/firestore';
import {
  categoryInfo, customCategoriesIn, formatDate, formatDateTimeOf, formatTime, isDeleted, recentPlaces,
  usableParts,
} from '@app/shared';
import { LocationSummary } from './LocationField.js';
import { FromTabNote } from './ExpenseList.js';
import { useExpenseTabs } from '../tab/api.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useComments, useExpense, useExpenses } from '../../hooks/useExpenses.js';
import { ExpenseHistory } from './ExpenseHistory.js';
import { celebrate } from '../moments/moments.js';
import { expensePermissions, restoreExpense, updateExpense } from './api.js';
import { ExpenseForm } from './ExpenseForm.js';
import { CategoryPicker } from './CategoryPicker.js';
import { ReceiptSection } from '../receipt/ReceiptSection.js';
import { CommentThread } from './CommentThread.js';
import { UnconfirmedNotice } from './UnconfirmedNotice.js';
import { AppShell } from '../../components/Layout.js';
import { Avatar, Button, Card, ErrorNote, FullPageSpinner, Heading,
} from '../../components/ui.js';
import { SplitBars } from '../../components/SplitBars.js';
import { involvementOf } from './days.js';
import { useMoney } from '../../lib/money.js';

export function EditExpensePage() {
  const money = useMoney();
  const { id: groupId, expenseId } = useParams<{ id: string; expenseId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading: groupLoading } = useGroup(groupId);
  const { members, byId, loading: membersLoading } = useMembers(groupId);
  const { expense, loading: expenseLoading } = useExpense(groupId, expenseId);
  const dateFormat = useDisplayDateFormat();
  const commentsByExpense = useComments(groupId);
  const { expenses: recent } = useExpenses(groupId);
  const [params] = useSearchParams();
  const tabOf = useExpenseTabs(groupId);

  if (groupLoading || membersLoading || expenseLoading) return <FullPageSpinner />;
  if (!group || !groupId || !expenseId || !user) return null;

  const back = `/group/${groupId}`;

  if (!expense) {
    return (
      <AppShell title="Edit" back={back}>
        <ErrorNote>That expense no longer exists.</ErrorNote>
      </AppShell>
    );
  }

  const myMemberId = members.find((m) => m.uid === user.uid)?.id ?? null;
  const fromTab = tabOf(expense);
  const receiverId = expense.type === 'settlement' ? (expense.splits[0]?.memberId ?? null) : null;
  const { canEdit, canCategorize, canManageReceipt, canConfirm, canRestore } = expensePermissions({
    expense,
    payerUid: byId[expense.paidBy]?.uid,
    receiverUid: receiverId ? (byId[receiverId]?.uid ?? null) : null,
    uid: user.uid,
    groupCreatedBy: group.createdBy,
    groupActive: group.status === 'active',
    tab: fromTab,
  });

  const discussion = (
    <Card className="space-y-3">
      <Heading aside={commentsByExpense[expenseId]?.length}>Comments</Heading>
      <CommentThread
        groupId={groupId}
        expenseId={expenseId}
        comments={commentsByExpense[expenseId] ?? []}
        members={members}
        uid={user.uid}
        isCreator={group.createdBy === user.uid}
        groupActive={group.status === 'active'}
      />
    </Card>
  );

  if (isDeleted(expense)) {
    const deleter =
      expense.deletedBy === user.uid ? 'you' : (members.find((m) => m.uid === expense.deletedBy)?.name ?? 'someone');
    return (
      <AppShell title="Deleted entry" back={back} members={members} me={myMemberId}>
        <DeletedNotice
          groupId={groupId}
          expenseId={expenseId}
          deleter={deleter}
          deletedAt={expense.deletedAt ? formatDateTimeOf(expense.deletedAt.toDate(), dateFormat) : null}
          canRestore={canRestore}
          summary={`${expense.description} · ${money.full(expense.amountPaise)} · ${byId[expense.paidBy]?.name ?? 'Someone'} paid`}
        />
        <ExpenseHistory groupId={groupId} expense={expense} membersById={byId} />
        {discussion}
      </AppShell>
    );
  }

  const isSettlement = expense.type === 'settlement';

  // Opening an expense shows it; editing is a deliberate step (`?edit=1`).
  if (!canEdit || params.get('edit') !== '1') {
    return (
      <AppShell
        title={isSettlement ? 'Payment' : 'Expense'}
        back={back}
        members={members}
        me={myMemberId}
        action={
          canEdit && (
            <Link to="?edit=1" replace>
              <Button variant="ghost" className="min-h-11 px-3">Edit</Button>
            </Link>
          )
        }
      >
        <ExpenseSummary expense={expense} byId={byId} myMemberId={myMemberId} />
        {fromTab ? (
          <FromTabNote groupId={groupId} tabId={fromTab.id} name={fromTab.name} />
        ) : fromTab === null && !canEdit && (
          <p className="text-sm text-pretty text-slate-500">
            {group.status === 'active'
              ? `Only ${byId[expense.paidBy]?.name ?? 'the person who paid'} or the group creator can edit this. Comment below if something is wrong.`
              : 'This group is closed, so it is read-only.'}
          </p>
        )}
        {!canEdit && canCategorize && (
          <CategoryCard
            groupId={groupId}
            expenseId={expenseId}
            value={expense.category ?? null}
            custom={customCategoriesIn(recent)}
          />
        )}
        {expense.unconfirmed && (
          <UnconfirmedNotice
            groupId={groupId}
            expenseId={expenseId}
            canConfirm={canConfirm}
            recorderName={members.find((m) => m.uid === expense.createdBy)?.name ?? 'whoever added it'}
            recordedByMe={expense.createdBy === user.uid}
            payment={
              receiverId
                ? {
                    payerName: byId[expense.paidBy]?.name ?? 'Someone',
                    receiverName: byId[receiverId]?.name ?? 'Someone',
                    amIPayer: expense.paidBy === myMemberId,
                    amIReceiver: receiverId === myMemberId,
                  }
                : null
            }
          />
        )}
        <ReceiptSection groupId={groupId} expense={expense} canManage={canManageReceipt} />
        <ExpenseHistory groupId={groupId} expense={expense} membersById={byId} />
        {discussion}
      </AppShell>
    );
  }

  // Mirrors updateExpense: a new amount from anyone but the receiver undoes their "Got it".
  const receiverUid = receiverId ? (byId[receiverId]?.uid ?? null) : null;
  const asksReceiver = receiverUid !== null && receiverUid !== user.uid;

  // The creator may fix anyone's entry; say so, so it is a deliberate act.
  const payerUid = byId[expense.paidBy]?.uid ?? null;
  const someoneElses = payerUid !== user.uid && !(payerUid === null && expense.createdBy === user.uid);

  return (
    <AppShell
      title={isSettlement ? 'Edit settlement' : 'Edit expense'}
      back={back}
      width={isSettlement ? 'narrow' : 'wide'}
      members={members}
      me={myMemberId}
      action={
        <Link to="." replace>
          <Button variant="ghost" className="min-h-11 px-3">Cancel</Button>
        </Link>
      }
    >
      {someoneElses && (
        <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-pretty text-amber-900">
          You're editing {byId[expense.paidBy]?.name ?? 'someone else'}'s {isSettlement ? 'payment' : 'expense'} as
          the group creator. Your changes show in its history under your name.
        </p>
      )}
      {asksReceiver && (
        <p className="text-sm text-pretty text-slate-500">
          If you change the amount, {byId[receiverId ?? '']?.name ?? 'the receiver'} will be asked to confirm it again.
        </p>
      )}
      <ExpenseForm
        members={members}
        myMemberId={myMemberId}
        submitLabel="Save changes"
        settlementMode={isSettlement}
        customCategories={customCategoriesIn(recent)}
        recentPlaces={recentPlaces(recent)}
        initial={{
          description: expense.description,
          note: expense.note ?? '',
          date: expense.date,
          // Expenses recorded before time existed open with the field blank
          // rather than being silently stamped with "now".
          time: expense.time ?? '',
          location: expense.location ?? null,
          category: expense.category ?? null,
          amountPaise: expense.amountPaise,
          paidBy: expense.paidBy,
          splitType: expense.splitType,
          splitValue: Object.fromEntries(expense.splits.map((s) => [s.memberId, s.input])),
          parts: usableParts(expense),
          unconfirmed: expense.unconfirmed === true,
        }}
        onSubmit={async (values) => {
          await updateExpense({
            groupId,
            expenseId,
            changes: {
              description: values.description,
              note: values.note,
              date: values.date,
              time: values.time || null,
              location: values.location,
              amountPaise: values.amountPaise,
              // A settlement's payer and split are fixed; only the amount, and
              // the transfers it is made of, move.
              ...(isSettlement
                ? { parts: values.parts }
                : {
                    category: values.category,
                    unconfirmed: values.unconfirmed,
                    paidBy: values.paidBy,
                    splitType: values.splitType,
                    splitInputs: values.splitInputs,
                  }),
            },
          });
                    celebrate({
            scene: 'edited',
            title: values.description.trim() || 'Payment',
            amount: money(values.amountPaise),
            note:
              asksReceiver && values.amountPaise !== expense.amountPaise
                ? `Awaiting ${byId[receiverId ?? '']?.name ?? 'the receiver'} again`
                : 'Changes saved',
            entryId: expenseId,
          });
          navigate(back, { replace: true });
        }}
      />
    </AppShell>
  );
}

/** The expense as it stands, read-only. */
function ExpenseSummary({
  expense,
  byId,
  myMemberId,
}: {
  expense: WithId<Expense<Timestamp>>;
  byId: Record<string, WithId<Member<Timestamp>>>;
  myMemberId: string | null;
}) {
  const money = useMoney();
  const dateFormat = useDisplayDateFormat();
  const nameOf = (id: string) => byId[id]?.name ?? 'Removed member';
  const category = categoryInfo(expense.category);
  const time = formatTime(expense.time);
  const isSettlement = expense.type === 'settlement';
  const payer = byId[expense.paidBy];
  const involvement = involvementOf(expense, myMemberId);
  const forYou =
    involvement.kind === 'lent'
      ? `You lent ${money(involvement.paise)} of it.`
      : involvement.kind === 'owe'
        ? `You owe ${money(involvement.paise)} of it.`
        : null;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl leading-snug font-semibold break-words">
          {isSettlement
            ? `${nameOf(expense.paidBy)} paid ${nameOf(expense.splits[0]?.memberId ?? '')}`
            : expense.description}
        </h2>
        <p className="tabular text-[clamp(2.5rem,13vw,3.25rem)] leading-none font-extrabold tracking-tight">
          {money(expense.amountPaise)}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {formatDate(expense.date, dateFormat)}
          {time && `, ${time}`}
          {!isSettlement && ` · ${category.emoji} ${category.label}`}
          {forYou && ` · ${forYou}`}
        </p>
      </div>
      {!isSettlement && (
        <>
          <div className="flex items-center gap-3 text-lg font-semibold">
            <Avatar id={expense.paidBy} name={payer?.name ?? '?'} photoURL={payer?.photoURL} className="size-12" />
            {expense.paidBy === myMemberId ? 'You' : nameOf(expense.paidBy)} paid all of it
          </div>
          <section className="space-y-2.5">
            <Heading aside={`${expense.splits.length} ${expense.splits.length === 1 ? 'person' : 'people'}`}>
              {SPLIT_HEADINGS[expense.splitType]}
            </Heading>
            <SplitBars splits={expense.splits} nameOf={(id) => (id === myMemberId ? 'You' : nameOf(id))} />
          </section>
        </>
      )}
      {expense.note && <p className="border-t border-slate-200 pt-4 text-base whitespace-pre-line">{expense.note}</p>}
      {expense.location && (
        <p className="border-t border-slate-200 pt-4 text-base">
          <LocationSummary location={expense.location} />
        </p>
      )}
    </div>
  );
}

const SPLIT_HEADINGS: Record<SplitType, string> = {
  equal: 'Split equally',
  portions: 'Split by portions',
  amount: 'Split by amount',
  percent: 'Split by percent',
};

/** For members who may not edit the expense: the category alone, saved on tap. */
function CategoryCard({
  groupId,
  expenseId,
  value,
  custom,
}: {
  groupId: string;
  expenseId: string;
  value: string | null;
  custom: readonly string[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="space-y-2">
      <CategoryPicker
        value={value}
        custom={custom}
        onChange={async (next) => {
          if (busy) return;
          setBusy(true);
          setError(null);
          try {
            await updateExpense({ groupId, expenseId, changes: { category: next } });
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <p className={`text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>
        {error ?? (busy ? 'Saving…' : 'Anyone in the group can set the category. It shows in the history below.')}
      </p>
    </Card>
  );
}

function DeletedNotice({
  groupId,
  expenseId,
  deleter,
  deletedAt,
  canRestore,
  summary,
}: {
  groupId: string;
  expenseId: string;
  deleter: string;
  deletedAt: string | null;
  canRestore: boolean;
  summary: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-xl bg-red-50 p-4 text-sm text-red-900 ring-1 ring-red-200 ring-inset">
      <p className="text-base font-semibold line-through decoration-red-300">{summary}</p>
      <p>
        Deleted by {deleter}
        {deletedAt && ` on ${deletedAt}`}. It no longer counts in anyone's balance.
      </p>
      {canRestore && (
        <Button
          type="button"
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
                            await restoreExpense(groupId, expenseId);
              celebrate({ scene: 'restored', title: 'Restored', note: 'It counts in the balances again', entryId: expenseId });
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          Restore it
        </Button>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
