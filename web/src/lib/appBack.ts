import { detectPlatform, isStandalonePwa } from './platform.js';
import { sectionOf } from './transitions.js';

/**
 * Back in the installed app on a phone. A browser's Back retraces every step,
 * so Home → group → Home → group takes four presses to leave. An app's Back
 * goes up: one press per screen under this one, then out. To get that, moving
 * to a screen that is already underneath goes back to it instead of adding it
 * on top once more. In a browser tab, and on a computer, nothing changes.
 */
export type Move = { back: number } | 'replace' | null;

/** The parts of a group are one screen, and so is a page whatever its query. */
function screenOf(url: URL): string {
  const section = sectionOf(url);
  return section ? `/group/${section.groupId}` : url.pathname.replace(/(.)\/$/, '$1');
}

/** `stack` is this app's history, `at` where it is now. Null: just go there as asked. */
export function planMove(stack: readonly string[], at: number, to: string): Move {
  const here = stack[at];
  if (here === undefined) return null;
  const target = screenOf(new URL(to, here));
  const current = screenOf(new URL(here));
  // Home is the bottom of the stack: from it everything is deeper.
  if (target === current || current === '/') return null;
  const under = stack.slice(0, at).map((url) => screenOf(new URL(url)));
  const found = target === '/' ? under.indexOf(target) : under.lastIndexOf(target);
  if (found !== -1) return { back: at - found };
  // Opened directly on some page, by a notification say: it gives way to the one above it.
  return target === '/' || current.startsWith(`${target}/`) ? 'replace' : null;
}

/** The part of the Navigation API used here; TypeScript does not know it yet, and older browsers lack it. */
interface NavigationApi {
  entries(): { url: string | null }[];
  currentEntry: { index: number } | null;
}

/** How to get to `to` from here, or null to go as usual. */
export function appMove(to: string): Move {
  const navigation = (window as { navigation?: NavigationApi }).navigation;
  if (!navigation?.currentEntry || !isStandalonePwa() || detectPlatform() === 'desktop') return null;
  return planMove(navigation.entries().map((entry) => entry.url ?? 'about:blank'), navigation.currentEntry.index, to);
}
