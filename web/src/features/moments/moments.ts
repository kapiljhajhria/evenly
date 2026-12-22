import { create } from 'zustand';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';

/** Which little scene plays. Preset category ids have one each. */
export type SceneName =
  | 'food' | 'snacks' | 'groceries' | 'drinks' | 'stay' | 'travel' | 'transport' | 'fuel' | 'shopping' | 'activities' | 'bills'
  | 'other' | 'payment' | 'even' | 'group' | 'joined' | 'tab' | 'edited' | 'deleted' | 'restored';

/** Something you just did that is worth a second of celebration. */
export interface Moment {
  scene: SceneName;
  title: string;
  note?: string;
  amountPaise?: number;
  /** The entry it made: its row lights up in the list. */
  entryId?: string;
  /** A custom category's own icon. */
  emoji?: string;
  /** Who it was shared between, to divide the bar by. */
  shares?: readonly { memberId: string; paise: number }[];
  /** For a payment: from whom to whom. */
  between?: readonly [from: string, to: string];
  members?: readonly WithId<Member<Timestamp>>[];
  me?: string | null;
}

interface MomentState {
  moment: (Moment & { serial: number }) | null;
    /** The entry just made, once its moment has cleared the view of the list. */
  freshId: string | null;
  dismiss: () => void;
}

/** As long as .arrive in motion.css: coming back later must not light it up again. */
const FRESH_FOR_MS = 1800;
let fading: ReturnType<typeof setTimeout> | undefined;

export const useMoments = create<MomentState>((set) => ({
  moment: null,
  freshId: null,
    dismiss: () => {
    set((state) => ({ moment: null, freshId: state.moment?.entryId ?? null }));
    clearTimeout(fading);
    fading = setTimeout(() => set({ freshId: null }), FRESH_FOR_MS);
  },
}));

let serial = 0;

export function celebrate(moment: Moment): void {
  serial += 1;
    useMoments.setState({ moment: { ...moment, serial }, freshId: null });
}
