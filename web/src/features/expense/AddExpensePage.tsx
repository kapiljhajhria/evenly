import { useNavigate, useParams } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useExpenses } from '../../hooks/useExpenses.js';
import { categoryInfo, computeSplits, customCategoriesIn, recentPlaces } from '@app/shared';
import { usePreferences } from '../../stores/preferences.js';
import { celebrate } from '../moments/moments.js';
import { sceneFor } from '../moments/scenes.js';
import { addExpense } from './api.js';
import { ExpenseForm } from './ExpenseForm.js';
import { loadLastSplit, saveLastSplit } from './lastSplit.js';
import { startingSplit } from './startingSplit.js';
import { pendingFor, queuePicked } from '../receipt/queue.js';
import { AppShell } from '../../components/Layout.js';
import { FullPageSpinner } from '../../components/ui.js';
import { useMoney } from '../../lib/money.js';

export function AddExpensePage() {
  const money = useMoney();
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading: groupLoading } = useGroup(groupId);
  const { members, loading: membersLoading } = useMembers(groupId);
  // The most recent page is enough to surface the group's custom categories.
  const { expenses } = useExpenses(groupId);
  const autoLocation = usePreferences((state) => state.autoLocation);
  const startWithLastSplit = usePreferences((state) => state.startWithLastSplit);

  if (groupLoading || membersLoading) return <FullPageSpinner />;
  if (!group || !groupId || !user) return null;

  const myMemberId = members.find((m) => m.uid === user.uid)?.id ?? null;
    const memberIds = members.map((m) => m.id);
  const start = startingSplit({
    defaults: group.defaultSplit,
    // Kept on this device only.
    last: startWithLastSplit ? loadLastSplit(user.uid, groupId) : null,
        memberIds,
  });

  return (
    <AppShell title="Add expense" back={`/group/${groupId}`} width="wide" members={members} me={myMemberId}>
      <ExpenseForm
        members={members}
        myMemberId={myMemberId}
        submitLabel="Save expense"
        withReceipt
        customCategories={customCategoriesIn(expenses)}
        autoLocate={autoLocation}
        recentPlaces={recentPlaces(expenses)}
        initial={start ?? {}}
        onSubmit={async (values) => {
          const pending = pendingFor(values.receipts);
          const expenseId = await addExpense({
            groupId,
            description: values.description,
            note: values.note,
            date: values.date,
            time: values.time,
            location: values.location,
            category: values.category,
            amountPaise: values.amountPaise,
            paidBy: values.paidBy,
            splitType: values.splitType,
            splitInputs: values.splitInputs,
            createdBy: user.uid,
            receipts: pending,
            unconfirmed: values.unconfirmed,
          });
          await queuePicked(user.uid, groupId, expenseId, values.receipts, pending);
          saveLastSplit(user.uid, groupId, values.splitType, values.splitInputs, memberIds);
                    const shares = computeSplits(values.amountPaise, values.splitType, values.splitInputs)
            .filter((split) => split.owedPaise > 0)
            .map((split) => ({ memberId: split.memberId, paise: split.owedPaise }));
          const category = categoryInfo(values.category);
          celebrate({
            scene: sceneFor(values.category),
            emoji: category.value && !category.preset ? category.emoji : undefined,
            title: values.description.trim(),
            amount: money(values.amountPaise),
            note: shares.length > 1 ? `Added, and split ${shares.length} ways` : 'Added',
            entryId: expenseId,
            shares,
            members,
            me: myMemberId,
          });
          navigate(`/group/${groupId}`, { replace: true });
        }}
      />
    </AppShell>
  );
}
