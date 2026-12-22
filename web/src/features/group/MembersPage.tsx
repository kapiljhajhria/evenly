import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { netFor } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { AppShell } from '../../components/Layout.js';
import { InlineEdit } from '../../components/InlineEdit.js';
import { Avatar, Button, Card, ErrorNote, FullPageSpinner, Heading, Input, Money } from '../../components/ui.js';
import { addMemberSlot, removeMember, renameMember } from './api.js';
import { InviteSheet } from './InviteSheet.js';
import { MAX_SLOT_NAME } from './constants.js';

function callableMessage(error: unknown): string {
  return (error as { message?: string }).message ?? 'That did not work.';
}

export function MembersPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { group, loading } = useGroup(groupId);
  const { members } = useMembers(groupId);

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <FullPageSpinner />;
  if (!group || !groupId) return null;

  const isCreator = group.createdBy === user?.uid;
  const isActive = group.status === 'active';
  const myMemberId = members.find((m) => m.uid === user?.uid)?.id ?? null;
  const balances = group.balances ?? {};

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (name === '') return;
    setAdding(true);
    setError(null);
    try {
      await addMemberSlot(groupId, name);
      setNewName('');
    } catch (err) {
      setError(callableMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const remove = async (memberId: string, name: string) => {
    if (!confirm(`Remove ${name} from this group?`)) return;
    setRemovingId(memberId);
    setError(null);
    try {
      await removeMember({ groupId, memberId });
    } catch (err) {
      setError(callableMessage(err));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <AppShell title="Members" back={`/group/${groupId}`} members={members} me={myMemberId}>
      <ErrorNote>{error}</ErrorNote>

      <ul className="-mt-3 divide-y divide-slate-200">
        {members.map((member) => {
          const net = netFor(balances, member.id);
          const isMe = member.id === myMemberId;
          const isGroupCreator = member.uid === group.createdBy;
          // The server is the authority; this only avoids offering a button
          // that is certain to fail. A zero balance still does not guarantee
          // removal — they may sit in expenses that net out.
          const removable = isCreator && isActive && !isGroupCreator && net === 0;

          return (
            <li key={member.id} className="flex min-h-[68px] items-center gap-3 py-2">
              <Avatar id={member.id} name={member.name} photoURL={member.photoURL} className="size-10" />

              <div className="min-w-0 flex-1">
                {isMe && isActive ? (
                  <InlineEdit
                    value={member.name}
                    label="Your name in this group"
                    maxLength={MAX_SLOT_NAME}
                    failureMessage="Could not rename."
                    onSave={(next) => renameMember(groupId, member.id, next)}
                    displayClassName="-mx-1 px-1 text-base font-semibold hover:bg-slate-100"
                    inputClassName="font-medium"
                  />
                ) : isCreator && isActive && member.uid === null ? (
                  <InlineEdit
                    value={member.name}
                    label={`Name for ${member.name}`}
                    maxLength={MAX_SLOT_NAME}
                    failureMessage="Could not rename."
                    onSave={(next) => renameMember(groupId, member.id, next)}
                    displayClassName="-mx-1 px-1 text-base font-semibold hover:bg-slate-100"
                    inputClassName="font-medium"
                  />
                ) : (
                  <p className="truncate text-base font-semibold">{member.name}</p>
                )}
                <p className="text-sm text-slate-500">
                  {member.uid === null ? 'Has not joined yet' : isMe ? 'You' : 'Joined'}
                  {isGroupCreator && ' · creator'}
                </p>
              </div>

              <div className="shrink-0 text-right">
                <Money paise={net} colored className="text-lg font-bold" />
                {removable && (
                  <button
                    type="button"
                    disabled={removingId !== null}
                    onClick={() => void remove(member.id, member.name)}
                    className="-my-1.5 flex min-h-11 w-full items-center justify-end text-sm text-slate-500 underline underline-offset-4 hover:text-red-600 disabled:opacity-50"
                  >
                    {removingId === member.id ? 'Removing…' : 'Remove'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {isCreator && isActive && (
        <Card className="space-y-3">
          <div>
            <Heading>Add someone</Heading>
            <p className="text-sm text-slate-500">
              New members start with a clean slate — they are not added to any expense already
              recorded, which is usually what you want.
            </p>
          </div>
          <form onSubmit={add} className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Their name"
                maxLength={MAX_SLOT_NAME}
                aria-label="New member name"
              />
            </div>
            <Button type="submit" busy={adding} disabled={newName.trim() === ''} className="shrink-0">
              Add
            </Button>
          </form>
          <p className="text-sm text-slate-500">
            Share the invite link afterwards so they can claim their spot.
          </p>
        </Card>
      )}

      {isCreator && isActive && (
        <p className="text-sm text-pretty text-slate-500">
          Someone can only be removed if they appear in no expense at all — not as a payer and not
          in any split. Otherwise their share would be stranded and the group could never settle.
        </p>
      )}

      {isActive && (
        <InviteSheet
          groupId={groupId}
          groupName={group.name}
          token={group.inviteToken}
          expiresAt={group.inviteTokenExpiresAt}
          isCreator={isCreator}
        />
      )}
    </AppShell>
  );
}
