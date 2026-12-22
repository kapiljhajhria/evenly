import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Timestamp } from 'firebase/firestore';
import type { Member, WithId } from '@app/shared';
import { formatDateTimeOf } from '@app/shared';
import { AccountControls } from './AccountControls.js';
import { PeopleProvider } from './people.js';

/** The mark keeps its own colours in every theme — it is the app icon. */
const LOGO_INK = 'oklch(0.23 0.01 60)';
const LOGO_MARIGOLD = 'oklch(0.86 0.14 82)';

/** The "=" mark: two even bars. Same idea as the app icon. */
export function LogoMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" style={{ fill: LOGO_INK }} />
      <rect x="8" y="11" width="16" height="3.5" rx="1.75" style={{ fill: LOGO_MARIGOLD }} />
      <rect x="8" y="17.5" width="16" height="3.5" rx="1.75" style={{ fill: LOGO_MARIGOLD }} />
    </svg>
  );
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark />
      <span className="text-2xl font-bold tracking-tight">Evenly</span>
    </span>
  );
}

/** One frame for every page, so its edges never move between them. */
const CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8';

const WIDTHS = {
  /** Forms and single-column screens: a readable line, from the same left edge. */
  narrow: 'max-w-2xl',
  /** Two columns on a laptop. */
  wide: '',
} as const;

const NO_ONE: readonly WithId<Member<Timestamp>>[] = [];

/**
 * Every page's frame. Top to bottom: the bar (title, theme, account), the
 * `hero` under it on the same colour, the `nav`, the page, and the `dock`: the
 * page's main actions, always at the thumb.
 */
export function AppShell({
  title,
  back,
  action,
  width = 'narrow',
  members = NO_ONE,
  me = null,
    hero,
  heroOn = 'always',
  nav,
  dock,
  children,
}: {
  title: ReactNode;
  back?: string;
  action?: ReactNode;
  width?: keyof typeof WIDTHS;
  /** The group's members and which one you are, so each has one colour on the page. */
  members?: readonly WithId<Member<Timestamp>>[];
  me?: string | null;
    hero?: ReactNode;
  heroOn?: 'always' | 'laptop';
  nav?: ReactNode;
  dock?: ReactNode;
  children: ReactNode;
}) {
  
  return (
    <PeopleProvider members={members} me={me}>
      <div className="flex min-h-dvh flex-col">
        <header
          className={`vt-head sticky top-0 z-20 bg-head text-on-head ${hero || nav ? '' : 'shadow-[0_1px_0_var(--color-slate-200)]'}`}
        >
          <div className={`${CONTAINER} flex h-14 items-center gap-1 sm:gap-3`}>
            <Link to="/" aria-label="Evenly — your groups" className="mr-1 hidden shrink-0 rounded-lg md:block">
              <LogoMark className="size-8" />
            </Link>
            {back && (
              <Link
                to={back}
                aria-label="Back"
                className="-ml-3 grid size-11 shrink-0 place-items-center rounded-xl transition hover:bg-current/10 md:ml-0"
              >
                <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m15 18-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            )}
            <h1 className="flex min-w-0 flex-1 text-2xl leading-tight font-bold">
              {typeof title === 'string' ? <span className="truncate">{title}</span> : title}
            </h1>
            {action}
            <AccountControls />
          </div>
        </header>
        {hero && (
          <div className={`vt-hero bg-head text-on-head ${heroOn === 'laptop' ? 'hidden lg:block' : ''}`}>
            <div className={`${CONTAINER} pt-1 pb-4`}>{hero}</div>
          </div>
        )}
        {nav && (
          <div className="vt-nav sticky top-14 z-10 border-b border-slate-200 bg-paper">
            <div className={CONTAINER}>{nav}</div>
          </div>
        )}
        <main className={`${CONTAINER} flex-1 py-5 sm:py-6 lg:py-8`}>
          <div className={`space-y-5 ${WIDTHS[width]}`}>{children}</div>
        </main>
        <BuildStamp className={CONTAINER} />
        {dock && (
          // The body keeps a gap for the iOS home indicator; the dock covers it.
          <div className="vt-dock sticky bottom-0 z-20 mb-[calc(env(safe-area-inset-bottom)*-1)] border-t border-slate-200 bg-paper pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <div className={`${CONTAINER} flex gap-2`}>{dock}</div>
          </div>
        )}
      </div>
    </PeopleProvider>
  );
}

/** Buttons in a dock: bigger than elsewhere, sharing the row. */
export const DOCK_BUTTON = 'min-h-[54px] w-full px-3 text-base whitespace-nowrap min-[360px]:text-lg';

export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ChevronIcon({ className = 'size-5 text-slate-400' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}

/**
 * One muted line at the foot of every page: which build this is and when it
 * last changed. "What does it say at the bottom?" is then enough to check
 * that two people are looking at the same version.
 */
export function BuildStamp({ className = '' }: { className?: string }) {
  const at = new Date(__BUILD__.at);
  const when = Number.isNaN(at.getTime()) ? __BUILD__.at : formatDateTimeOf(at);
  return (
    <footer className={`${className} pt-6 pb-4 text-xs text-slate-400`}>
      <span title={__BUILD__.at}>
        Evenly · {__BUILD__.commit ? `version ${__BUILD__.commit}` : 'dev build'} · updated {when}
      </span>
    </footer>
  );
}
