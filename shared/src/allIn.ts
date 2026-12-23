import type { Member } from './types.js';

type Ticks = Pick<Member<unknown>, 'uid' | 'allInAt'>;

/**
 * Who has ticked "all my expenses are in", out of everyone who has joined.
 *
 * `ready` is when payment details open up (see getPayTo in functions). Half,
 * not everyone: one person who never opens the app must not stop the rest
 * from paying.
 */
export function allInSummary<M extends Ticks>(members: readonly M[]): { confirmed: M[]; joined: M[]; everyone: boolean; needed: number; ready: boolean } {
  const joined = members.filter((m) => m.uid !== null);
  const confirmed = joined.filter((m) => Boolean(m.allInAt));
  const needed = Math.ceil(joined.length / 2);
  return {
    confirmed,
    joined,
    everyone: joined.length > 0 && confirmed.length === joined.length,
    needed,
    ready: joined.length > 0 && confirmed.length >= needed,
  };
}
