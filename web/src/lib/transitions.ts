import { flushSync } from 'react-dom';

/**
 * How one screen turns into the next. The browser's view transitions do the
 * drawing (see motion.css); this decides which way things move, from where you
 * are and where you are going, and puts it on <html data-nav>.
 */
export type NavKind =
  /** Between the parts of one group: the frame stays, the content changes. */
  | 'section-next'
  | 'section-prev'
  /** Deeper into something, and back out. */
  | 'forward'
  | 'back'
  /** A form comes up over the page, and goes down again. */
  | 'raise'
  | 'lower'
  | 'fade';

export interface Place {
  pathname: string;
  search: string;
}

/** The parts of a group, in the order of its row of tabs. */
export const SECTIONS = ['expenses', 'balances', 'tabs', 'insights', 'export'] as const;
export type Section = (typeof SECTIONS)[number];

export function sectionOf({ pathname, search }: Place): { groupId: string; section: Section } | null {
  const match = /^\/group\/([^/]+)(?:\/(tabs|insights))?\/?$/.exec(pathname);
  if (!match) return null;
  const view = new URLSearchParams(search).get('view');
  const section = (match[2] as Section | undefined) ?? (view === 'balances' || view === 'export' ? view : 'expenses');
  return { groupId: match[1]!, section };
}

const isForm = ({ pathname }: Place) => pathname === '/new' || /^\/group\/[^/]+\/(add|settle)\/?$/.test(pathname);

function depth(place: Place): number {
  if (place.pathname === '/') return 0;
    if (sectionOf(place)) return 1;
  // One setting's page, inside Settings.
  return /^\/settings\/[^/]+/.test(place.pathname) ? 3 : 2;
}

export function navKind(from: Place, to: Place): NavKind {
  const a = sectionOf(from);
  const b = sectionOf(to);
  if (a && b && a.groupId === b.groupId) {
    const step = SECTIONS.indexOf(b.section) - SECTIONS.indexOf(a.section);
    return step === 0 ? 'fade' : step > 0 ? 'section-next' : 'section-prev';
  }
  if (from.pathname === to.pathname) return 'fade';
  if (isForm(to)) return 'raise';
  if (isForm(from)) return 'lower';
  const deeper = depth(to) - depth(from);
  return deeper === 0 ? 'fade' : deeper > 0 ? 'forward' : 'back';
}

export function setNav(kind: NavKind | 'theme' | 'none'): void {
  document.documentElement.dataset.nav = kind;
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Light to dark (or one theme to another) as a circle opening from where you tapped. */
export function revealTheme(at: { clientX: number; clientY: number } | null, change: () => void): void {
  if (!document.startViewTransition || reduced()) {
    change();
    return;
  }
  const x = at?.clientX || innerWidth / 2;
  const y = at?.clientY || innerHeight / 2;
  const root = document.documentElement;
  root.style.setProperty('--reveal-x', `${x}px`);
  root.style.setProperty('--reveal-y', `${y}px`);
  root.style.setProperty('--reveal-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  setNav('theme');
  document.startViewTransition(() => flushSync(change));
}
