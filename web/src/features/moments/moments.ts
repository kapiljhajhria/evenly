import { create } from 'zustand';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';
import { usePreferences } from '../../stores/preferences.js';

/** Which little scene plays. Preset category ids have one each. */
export type SceneName =
  | 'food' | 'snacks' | 'groceries' | 'drinks' | 'stay' | 'travel' | 'transport' | 'fuel' | 'shopping' | 'activities' | 'bills'
  | 'other' | 'payment' | 'even' | 'group' | 'joined' | 'tab' | 'edited' | 'deleted' | 'restored';

/** Something you just did that is worth a second of celebration. */
export interface Moment {
  scene: SceneName;
  title: string;
  note?: string;
  /** Already written out: the card shows over any page, whatever its currency. */
  amount?: string;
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

/** Let the page finish sliding first, so the two do not compete. */
export const AFTER_PAGE_MS = 340;
/** As long as .arrive in motion.css: coming back later must not light it up again. */
const FRESH_FOR_MS = 1800;
let fading: ReturnType<typeof setTimeout> | undefined;

export const useMoments = create<MomentState>((set) => ({
  moment: null,
  freshId: null,
    dismiss: () => {
    const entryId = useMoments.getState().moment?.entryId ?? null;
    set({ moment: null });
    lightUp(entryId);
  },
}));

function lightUp(entryId: string | null): void {
  useMoments.setState({ freshId: entryId });
  clearTimeout(fading);
  fading = setTimeout(() => useMoments.setState({ freshId: null }), FRESH_FOR_MS);
}

let serial = 0;

export function celebrate(moment: Moment): void {
    // No card, but the list still shows which entry is the new one.
  if (usePreferences.getState().saveAnimation === 'off') {
    clearTimeout(fading);
    fading = setTimeout(() => lightUp(moment.entryId ?? null), AFTER_PAGE_MS);
    return;
  }
  serial += 1;
    useMoments.setState({ moment: { ...moment, serial }, freshId: null });
}
