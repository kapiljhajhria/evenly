import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { DefaultSplit, Member, WithId } from '@app/shared';
import { isMuted } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useUnconfirmedExpenses } from '../../hooks/useExpenses.js';
import { AppShell, ChevronIcon } from '../../components/Layout.js';
import { SettingSwitch } from '../../components/SettingRow.js';
import { Button, Card, ErrorNote, FullPageSpinner, Heading } from '../../components/ui.js';
import { SplitEditor } from '../expense/SplitEditor.js';
import { defaultSplitFrom, defaultSplitValue } from '../expense/startingSplit.js';
import { setMuted, useNotificationPrefs } from '../notifications/prefs.js';
import { currencyName } from '../../lib/currencies.js';
import { useMoney } from '../../lib/money.js';
import { setDefaultSplit } from './api.js';
import { SimplifySetting } from './BalancesView.js';
import { ClosedCard, SettledCard } from './CloseGroupCard.js';
import { DeleteGroupCard } from './DeleteGroupCard.js';
import { EditableGroupName } from './EditableGroupName.js';
import { InviteSheet } from './InviteSheet.js';
import { GroupPayTo } from '../payments/GroupPayTo.js';

type Members = WithId<Member<Timestamp>>[];

/**
 * Everything one group can be set to, in one place. What only the creator may
 * change (firestore.rules) is a control for them and a plain fact for others.
 * The shortcuts on the group's own pages stay where they are.
 */
export function GroupSettingsPage() {
  const money = useMoney();
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { group, loading, error } = useGroup(groupId);
  const { members } = useMembers(groupId);
  const unconfirmed = useUnconfirmedExpenses(groupId);

  if (loading) return <FullPageSpinner />;
  if (error || !group || !groupId || !user) {
    return (
      <AppShell title="Group settings" back="/">
        <ErrorNote>{error?.message ?? 'This group is not available to you.'}</ErrorNote>
      </AppShell>
    );
  }

  const isCreator = group.createdBy === user.uid;
  const isActive = group.status === 'active';
  const canEdit = isCreator && isActive;
  const nameOfUid = (uid: string | null | undefined) =>
    uid === user.uid ? 'you' : (members.find((m) => m.uid === uid)?.name ?? 'the group creator');
  const myMemberId = members.find((m) => m.uid === user.uid)?.id ?? null;

  return (
    <AppShell title="Group settings" back={`/group/${groupId}`} members={members} me={myMemberId}>
      <Card>
        <p className="text-sm text-slate-500">
          {canEdit ? 'Name, for everyone' : isCreator ? 'Your group' : `Created by ${nameOfUid(group.createdBy)}`}
        </p>
        <div className="flex min-h-11 items-center">
          {canEdit ? (
            <EditableGroupName groupId={groupId} name={group.name} />
          ) : (
            <p className="text-2xl leading-tight font-bold break-words">{group.name}</p>
          )}
        </div>
      </Card>

      {group.status === 'deleted' && (
        <Card>
          <p className="text-base text-pretty text-slate-600">
            This group was deleted, so nothing in it can change.{' '}
            <Link to={`/group/${groupId}`} className="font-semibold underline underline-offset-4">
              Open the group
            </Link>{' '}
            {isCreator ? 'to restore it.' : 'to see its records.'}
          </p>
        </Card>
      )}

      {isActive && myMemberId && <GroupPayTo uid={user.uid} groupId={groupId} currency={money.currency} />}

      <MuteSetting groupId={groupId} uid={user.uid} />

      <Card className="space-y-3">
        <Heading>Splitting and settling</Heading>
        <Fact title="Currency">{currencyName(money.currency)} ({money.currency}). Set when the group was created, and can’t be changed.</Fact>
        {members.length > 1 && (
          canEdit ? (
            <UsualSplit
              // Someone else's change, or a new member, starts it afresh.
              key={JSON.stringify([group.defaultSplit, members.map((m) => m.id)])}
              groupId={groupId}
              saved={group.defaultSplit}
              members={members}
            />
          ) : (
            <Fact title="Usual split">{usualSplitWords(group.defaultSplit, members)}</Fact>
          )
        )}
        {canEdit ? (
          <SimplifySetting groupId={groupId} simplify={group.simplifyDebts === true} />
        ) : (
          <Fact title="Suggest fewest payments">
            {group.simplifyDebts === true
              ? 'On: Settle up may route a debt through fewer payments.'
              : 'Off: Settle up asks each person to pay exactly who they owe.'}
          </Fact>
        )}
        {!canEdit && isActive && (
          <p className="text-sm text-slate-500">Only {nameOfUid(group.createdBy)} can change these.</p>
        )}
      </Card>

      <Card>
        <Link to={`/group/${groupId}/members`} className="flex min-h-12 items-center justify-between gap-3 text-base font-semibold">
          <span>
            Members
            <span className="block text-sm font-normal text-slate-500">
              {members.length} {members.length === 1 ? 'person' : 'people'}. Names, and who has joined
            </span>
          </span>
          <ChevronIcon />
        </Link>
      </Card>

      {isActive && (
        <InviteSheet
          groupId={groupId}
          groupName={group.name}
          token={group.inviteToken}
          expiresAt={group.inviteTokenExpiresAt}
          isCreator={isCreator}
        />
      )}

      {group.status !== 'deleted' && (isCreator || group.status === 'closed') && (
        <Card className="space-y-4">
          <Heading>Close or delete</Heading>
          {group.status === 'closed' ? (
            <ClosedCard
              groupId={groupId}
              isCreator={isCreator}
              closedByName={group.closedBy ? nameOfUid(group.closedBy) : null}
              closedAtMs={group.closedAt?.toMillis() ?? null}
              unused={!group.lastExpenseAt}
            />
          ) : group.lastExpenseAt && group.balancesZero ? (
            <SettledCard
              groupId={groupId}
              isCreator={isCreator}
              zeroSinceMs={group.zeroSince?.toMillis() ?? null}
              lastExpenseAtMs={group.lastExpenseAt?.toMillis() ?? null}
              unconfirmedCount={unconfirmed.length}
            />
          ) : (
            <p className="text-sm text-pretty text-slate-500">
              You can close the group once everyone is settled up. It also closes by itself a week after that.
            </p>
          )}
          {isCreator && <DeleteGroupCard groupId={groupId} groupName={group.name} />}
        </Card>
      )}
    </AppShell>
  );
}

function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-slate-200 pt-3">
      <p className="text-base font-semibold">{title}</p>
      <p className="text-sm text-pretty text-slate-500">{children}</p>
    </div>
  );
}

function MuteSetting({ groupId, uid }: { groupId: string; uid: string }) {
  const prefs = useNotificationPrefs();
  const [error, setError] = useState<string | null>(null);
  const change = async (muted: boolean) => {
    setError(null);
    try {
      await setMuted(uid, groupId, muted);
    } catch (err) {
      setError((err as Error).message || 'Could not change this.');
    }
  };
  return (
    <Card>
      <Heading aside="only you">Notifications</Heading>
      <SettingSwitch
        label="Mute this group"
        hint="No notifications about it on any of your devices, not even payments to you. Nobody else is told."
        checked={isMuted(prefs, groupId)}
        onChange={(muted) => void change(muted)}
      />
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

function usualSplitWords(saved: DefaultSplit | null, members: Members): string {
  const value = defaultSplitValue(saved, members.map((m) => m.id));
  if (!value) return 'None set: everyone pays an equal share.';
  const inIt = members.filter((m) => m.id in value).map((m) => `${m.name} ${value[m.id]}`);
  const out = members.filter((m) => !(m.id in value)).map((m) => m.name);
  return `Portions: ${inIt.join(', ')}.${out.length > 0 ? ` Left out: ${out.join(', ')}.` : ''}`;
}

/** The portions every new expense here starts from. */
function UsualSplit({ groupId, saved, members }: { groupId: string; saved: DefaultSplit | null; members: Members }) {
  const ids = members.map((m) => m.id);
  const equal = Object.fromEntries(ids.map((id) => [id, 1]));
  const before = defaultSplitValue(saved, ids);
  const [value, setValue] = useState(before ?? equal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const portions = (of: Record<string, number>) => JSON.stringify(ids.map((id) => of[id] ?? 0));
  const changed = portions(value) !== portions(before ?? equal);
  const nobody = Object.values(value).every((n) => n === 0);

  const save = async (next: DefaultSplit | null) => {
    setBusy(true);
    setError(null);
    try {
      await setDefaultSplit(groupId, next);
    } catch (err) {
      setError((err as Error).message || 'Could not save this.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-slate-200 pt-3">
      <div>
        <p className="text-base font-semibold">Usual split</p>
        <p className="text-sm text-pretty text-slate-500">
          Every new expense here starts from this, for everyone. Each one can still be changed. Give someone 2 portions
          if they cover a partner who isn’t in the group.
        </p>
      </div>
      <SplitEditor
        portionsOnly
        members={members}
        amountPaise={0}
        splitType="portions"
        value={value}
        onSplitTypeChange={() => undefined}
        onChange={setValue}
      />
      {nobody && <ErrorNote>Someone has to be in it.</ErrorNote>}
      {(changed || before) && (
        <div className="flex flex-wrap gap-2">
          {changed && (
            <Button type="button" busy={busy} disabled={nobody} onClick={() => void save(defaultSplitFrom(value, ids))}>
              Save usual split
            </Button>
          )}
          {changed ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setValue(before ?? equal)}>
              Cancel
            </Button>
          ) : (
            <Button type="button" variant="secondary" busy={busy} onClick={() => void save(null)}>
              Go back to equal
            </Button>
          )}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
