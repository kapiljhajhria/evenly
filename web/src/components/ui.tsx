import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { useMoney } from '../lib/money.js';
import { usePersonStyle } from './people.js';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-on-solid hover:bg-brand-700 active:bg-brand-700',
  secondary: 'bg-btn2 text-on-btn2 ring-1 ring-slate-200 ring-inset hover:ring-slate-400',
  ghost: 'hover:bg-current/10',
  danger: 'bg-red-600 text-on-tone hover:bg-red-700',
};

export function Button({
  variant = 'primary',
  className = '',
  busy = false,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-btn px-[min(1.25rem,5vw)] text-[length:min(1rem,5vw)] font-bold transition active:scale-[0.96] disabled:opacity-50 disabled:active:scale-100 ${BUTTON_STYLES[variant]} ${className}`}
    >
      {busy && <Spinner className="size-4" />}
      {children}
    </button>
  );
}

/** The box every field shares: inputs, selects and text areas. */
export const CONTROL =
  'w-full rounded-xl border-0 bg-white px-3 text-base text-slate-900 ring-1 ring-slate-300 ring-inset outline-none transition placeholder:text-slate-400 hover:ring-slate-400 focus:ring-2 focus:ring-brand-600';

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`min-h-12 ${CONTROL} ${className}`} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-slate-900">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/** One part of a page: no box, just a line between it and the part above. */
export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`border-t border-slate-200 pt-5 first:border-t-0 first:pt-0 ${className}`}>{children}</div>;
}

/** A box, for the few things that must stand apart from the page: a form in a list, a warning. */
export function Panel({ className = 'bg-white ring-slate-200', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl p-4 ring-1 ring-inset ${className}`}>{children}</div>;
}

/** A section's heading, with an optional quiet fact at the right. */
export function Heading({ children, aside, className = '' }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className}`}>
      <h2 className="min-w-0 text-lg leading-snug font-bold">{children}</h2>
      {aside && <span className="tabular shrink-0 text-sm text-slate-500">{aside}</span>}
    </div>
  );
}

/** Two to four choices side by side; the picked one is raised. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
    const at = options.findIndex(([key]) => key === value);
  return (
    <div role="tablist" aria-label={label} className="relative flex gap-1 rounded-xl bg-track p-1">
      {/* One raised piece that slides to the picked choice. All choices are equally wide. */}
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-lg bg-white ring-1 ring-slate-200 transition-transform duration-300 ease-(--ease) ring-inset"
        style={{
          width: `calc((100% - 0.5rem - ${options.length - 1} * 0.25rem) / ${options.length})`,
          transform: `translateX(calc(${at} * (100% + 0.25rem)))`,
        }}
      />
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className="relative min-h-11 min-w-0 flex-1 rounded-lg px-0.5 text-[length:min(1rem,5vw)] font-semibold text-slate-700 transition aria-selected:text-slate-900"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A styled checkbox: the input stays real (and focusable); the span is the track. Goes inside a <label>. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <span className="relative shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative block h-[30px] w-[52px] rounded-full bg-slate-500 transition peer-checked:bg-brand-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600 peer-disabled:opacity-50 after:absolute after:top-[3px] after:left-[3px] after:size-[24px]  after:rounded-full after:bg-paper after:transition after:duration-300 after:ease-(--spring) peer-checked:after:translate-x-[22px] peer-checked:after:bg-on-solid"
      />
    </span>
  );
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** For one part of a page still on its way; late to appear, so a quick answer shows no spinner at all. */
export function Loading() {
  return (
    <div className="appear-late flex justify-center py-10 text-slate-400">
      <Spinner className="size-6" />
    </div>
  );
}

/** After this long something is wrong, and an installed app has no reload button of its own. */
const SLOW_MS = 8000;

export function FullPageSpinner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center text-slate-400">
      <Spinner className="size-8" />
      {slow && (
        <div role="status" className="space-y-3 text-slate-900">
          <p className="text-base text-pretty">This is taking longer than it should. Your connection may be slow.</p>
          <Button onClick={() => window.location.reload()}>Try again</Button>
          {/* A plain link: a fresh start, whatever this page was stuck on. */}
          <a href="/" className="flex min-h-11 items-center justify-center text-base font-semibold underline underline-offset-4">
            Go to your groups
          </a>
        </div>
      )}
    </div>
  );
}

/**
 * A person's tile. `id` is the member id: inside a group it gives everyone
 * their own colour (see people.tsx). A photo keeps that colour as its rim.
 */
export function Avatar({
  id = null,
  name,
  photoURL,
  className = 'size-9',
}: {
  id?: string | null;
  name: string;
  photoURL?: string | null;
  className?: string;
}) {
  const style = usePersonStyle()(id, name);
  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        className={`${className} shrink-0 rounded-xl border-2 object-cover`}
        style={{ borderColor: style.background as string }}
      />
    );
  }
  const pixels = Number(/size-(\d+)/.exec(className)?.[1] ?? 9) * 4;
  return (
    <span
      className={`${className} grid shrink-0 place-items-center rounded-xl leading-none font-bold`}
      style={{ ...style, fontSize: Math.round(pixels * 0.38) }}
      aria-hidden
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

/** Positive = they are owed. Colour and sign always agree with that. */
export function Money({ paise, colored = false, className = '' }: { paise: number; colored?: boolean; className?: string }) {
  const money = useMoney();
  const tone = !colored ? '' : paise > 0 ? 'text-emerald-600' : paise < 0 ? 'text-red-600' : 'text-slate-400';
  return <span className={`tabular ${tone} ${className}`}>{money(paise)}</span>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200 ring-inset">
      {children}
    </p>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="space-y-3 py-10">
      {/* The app's two bars, still empty. */}
      <span aria-hidden className="block w-24 space-y-1.5 pb-2">
        <span className="block h-5 rounded-md bg-track" />
        <span className="block h-5 rounded-md bg-track" />
      </span>
      <p className="text-2xl leading-tight font-bold text-balance">{title}</p>
      <p className="max-w-sm text-base text-pretty text-slate-500">{body}</p>
      {action}
    </div>
  );
}
