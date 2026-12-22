import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';

/** How many --person-N colours themes.css defines. */
const PERSON_COLORS = 9;

interface People {
  /** Member id → colour number. */
  slots: ReadonlyMap<string, number>;
  me: string | null;
}

const PeopleContext = createContext<People>({ slots: new Map(), me: null });

/**
 * Gives every member of a group one colour for the whole screen: tile, bar,
 * strip. In order of joining the list, so adding someone never recolours the
 * others. You are not in the palette; your colour is the theme's bar.
 */
export function assignSlots(members: readonly WithId<Member<Timestamp>>[], me: string | null): Map<string, number> {
  const added = (member: Member<Timestamp>) => member.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  return new Map(
    members
      .filter((member) => member.id !== me)
      .sort((a, b) => added(a) - added(b) || (a.id < b.id ? -1 : 1))
      .map((member, index) => [member.id, index % PERSON_COLORS]),
  );
}

export function PeopleProvider({
  members,
  me,
  children,
}: {
  members: readonly WithId<Member<Timestamp>>[];
  me: string | null;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ slots: assignSlots(members, me), me }), [members, me]);
  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

const hashSlot = (text: string): number => {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % PERSON_COLORS;
};

/** Fill and text colour for a person. Outside a group, or for someone removed, the colour comes from the name. */
export function usePersonStyle(): (memberId: string | null, name?: string) => CSSProperties {
  const { slots, me } = useContext(PeopleContext);
  return (memberId, name = '') =>
    memberId !== null && memberId === me
      ? { background: 'var(--color-bar)', color: 'var(--color-on-bar)' }
      : {
          background: `var(--person-${(memberId === null ? undefined : slots.get(memberId)) ?? hashSlot(name)})`,
          color: 'var(--on-person)',
        };
}
