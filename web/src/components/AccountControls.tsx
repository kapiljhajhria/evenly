import type { ReactNode } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../hooks/useAuth.js';
import { revealTheme } from '../lib/transitions.js';
import { usePreferences } from '../stores/preferences.js';
import { PeopleProvider } from './people.js';
import { Avatar } from './ui.js';

/**
 * The right end of every page's top bar: one tap for light / dark, and your
 * avatar for Profile and Settings. Same place on every screen, so neither
 * ever needs a trip back to Home.
 */
export function AccountControls() {
  return (
    <div className="-mr-1.5 flex shrink-0 items-center">
      <ThemeToggle />
      <AccountMenu />
    </div>
  );
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');
const subscribeSystem = (onChange: () => void) => {
  const query = darkQuery();
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Flips what you see now. "System" stays available in Settings → Appearance. */
function ThemeToggle() {
  const appearance = usePreferences((state) => state.appearance);
  const setAppearance = usePreferences((state) => state.setAppearance);
  const systemDark = useSyncExternalStore(subscribeSystem, () => darkQuery().matches);
  const dark = appearance === 'dark' || (appearance === 'system' && systemDark);

  return (
    <button
      type="button"
      onClick={(event) => revealTheme(event, () => setAppearance(dark ? 'light' : 'dark'))}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className="grid size-11 place-items-center rounded-xl transition hover:bg-current/10 active:scale-95"
    >
      {dark ? (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6Z" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

function AccountMenu() {
  const { user, displayName, photoURL } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Leaving the page closes it; so do a tap elsewhere and Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const name = displayName ?? user.email ?? '?';

  return (
    <div ref={wrapper} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your profile and settings"
        className="grid size-11 place-items-center rounded-xl transition hover:bg-current/10 active:scale-95"
      >
        <PeopleProvider members={[]} me="me">
          <Avatar id="me" name={name} photoURL={photoURL} className="size-8" />
        </PeopleProvider>
      </button>

      {open && (
        <div
          role="menu"
          className="settle-in absolute top-full right-0 z-30 mt-1 w-60 overflow-hidden rounded-xl bg-white p-1.5 text-slate-900 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.35)] ring-1 ring-slate-200"
        >
          <p className="truncate px-3 pt-2 pb-2.5 text-xs text-slate-500">
            Signed in as <span className="font-medium text-slate-800">{displayName ?? user.email}</span>
          </p>
          <MenuLink to="/profile" label="Your profile" icon={<path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" strokeLinecap="round" />} />
          <MenuLink to="/stats" label="Your stats" icon={<path d="M5 20v-7M12 20V4M19 20v-11" strokeLinecap="round" />} />
          <MenuLink
            to="/settings"
            label="Settings"
            icon={
              <>
                <path d="M4 7h10M18 7h2M4 17h4M12 17h8" strokeLinecap="round" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </>
            }
          />
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  return (
    <Link
      to={to}
      role="menuitem"
      className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-base font-medium text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100"
    >
      <svg viewBox="0 0 24 24" className="size-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        {icon}
      </svg>
      {label}
    </Link>
  );
}
