import { onSnapshot, type Timestamp } from 'firebase/firestore';
import type { Group, Member, WithId } from '@app/shared';
import { groupDoc, membersCol } from '../lib/paths.js';
import { useLive, type Source } from './live.js';

export interface GroupState {
  group: WithId<Group<Timestamp>> | null;
  loading: boolean;
  error: Error | null;
}

const GROUP_LOADING: GroupState = { group: null, loading: true, error: null };
const NO_GROUP: GroupState = { group: null, loading: false, error: null };

export const groupSource = (groupId: string): Source<GroupState> => ({
  key: `group/${groupId}`,
  initial: GROUP_LOADING,
  start: (emit) =>
    onSnapshot(
      groupDoc(groupId),
      (snap) =>
        emit({
          group: snap.exists() ? { id: snap.id, ...(snap.data() as Group<Timestamp>) } : null,
          loading: false,
          error: null,
        }),
      (error) => emit({ group: null, loading: false, error }, true),
    ),
});

/** Live group doc. One read on open, then push-only. Balances come from here. */
export function useGroup(groupId: string | undefined): GroupState {
  return useLive(groupId ? groupSource(groupId) : null, NO_GROUP);
}

export interface MembersState {
  members: WithId<Member<Timestamp>>[];
  byId: Record<string, WithId<Member<Timestamp>>>;
  loading: boolean;
  error: Error | null;
}

const MEMBERS_LOADING: MembersState = { members: [], byId: {}, loading: true, error: null };
const NO_MEMBERS: MembersState = { ...MEMBERS_LOADING, loading: false };

export const membersSource = (groupId: string): Source<MembersState> => ({
  key: `members/${groupId}`,
  initial: MEMBERS_LOADING,
  start: (emit) =>
    onSnapshot(
      membersCol(groupId),
      (snap) => {
        const members = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Member<Timestamp>) }));
        emit({ members, byId: Object.fromEntries(members.map((m) => [m.id, m])), loading: false, error: null });
      },
      (error) => emit({ members: [], byId: {}, loading: false, error }, true),
    ),
});

export function useMembers(groupId: string | undefined): MembersState {
  return useLive(groupId ? membersSource(groupId) : null, NO_MEMBERS);
}

/** Which slot is mine in this group — drives "you owe" framing everywhere. */
export function useMyMemberId(members: WithId<Member<Timestamp>>[], uid: string | undefined): string | null {
  return members.find((m) => m.uid === uid)?.id ?? null;
}
