import type { DateFormat } from '@app/shared';
import { DATE_FORMATS, DEFAULT_DISPLAY_DATE_FORMAT, DEFAULT_INPUT_DATE_FORMAT, formatDate } from '@app/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { AppShell, ChevronIcon } from '../../components/Layout.js';
import { SettingSwitch } from '../../components/SettingRow.js';
import { Card, Heading } from '../../components/ui.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useLaptop } from '../../hooks/useLaptop.js';
import { usePreferences } from '../../stores/preferences.js';
import { NotificationsCard } from '../notifications/NotificationsCard.js';
import { useNotificationPrefs } from '../notifications/prefs.js';
import { PUSH_CHANGED, pushState, type PushState } from '../notifications/push.js';
import { useIsAdmin } from '../admin/useIsAdmin.js';
import { InstallSettings } from '../install/InstallCard.js';
import { AppearanceCard, useLookSummary } from './AppearanceCard.js';

/** A fixed sample, so every option shows the same day and is easy to compare. */
const SAMPLE = '2026-08-15';

const PARTS = {
  appearance: { title: 'Look and feel', page: AppearanceCard },
  notifications: { title: 'Notifications', page: NotificationsCard },
  adding: { title: 'Adding expenses', page: AddingSettings },
  dates: { title: 'Dates', page: DateSettings },
  app: { title: 'App', page: AppSettings },
} satisfies Record<string, { title: string; page: () => ReactNode }>;
type Part = keyof typeof PARTS;
const isPart = (value: string | undefined): value is Part => value !== undefined && Object.hasOwn(PARTS, value);

/**
 * A short list, each row saying how it is set now and opening its own page.
 * On a laptop the list stays at the left with the open part beside it.
 */
export function SettingsPage() {
  const { part } = useParams<{ part: string }>();
  const laptop = useLaptop();

  if (part !== undefined && !isPart(part)) return <Navigate to="/settings" replace />;
  if (laptop && !part) return <Navigate to="/settings/appearance" replace />;

  const Page = part && PARTS[part].page;
  if (laptop) {
    return (
      <AppShell title="Settings" back="/" width="wide">
        <div className="grid grid-cols-[20rem_minmax(0,42rem)] items-start gap-12">
          <div className="sticky top-22">
            <SettingsList current={part} />
          </div>
          <div className="space-y-5">{Page && <Page />}</div>
        </div>
      </AppShell>
    );
  }
  return (
    <AppShell title={part ? PARTS[part].title : 'Settings'} back={part ? '/settings' : '/'}>
      {Page ? <Page /> : <SettingsList />}
    </AppShell>
  );
}

function SettingsList({ current }: { current?: Part }) {
  const { user, displayName } = useAuth();
  const { displayDateFormat, autoLocation, startWithLastSplit } = usePreferences();
  const look = useLookSummary();
  const now: Record<Part, string> = {
    appearance: look,
    notifications: useNotificationSummary(),
    adding: `Location ${autoLocation ? 'on' : 'off'}, last split ${startWithLastSplit ? 'on' : 'off'}`,
    dates: formatDate(SAMPLE, displayDateFormat),
    app: 'Install, version, everything it does',
  };
  return (
    <nav aria-label="Settings" className="space-y-5">
      <ul className="divide-y divide-slate-200 border-b border-slate-200 lg:divide-y-0 lg:border-b-0">
        <li>
          <Row to="/profile" title="You and UPI" now={displayName ?? user?.email ?? ''} icon={ICONS.you} color={0} />
        </li>
        {(Object.keys(PARTS) as Part[]).map((key, i) => (
          <li key={key}>
            <Row
              to={`/settings/${key}`}
              title={PARTS[key].title}
              now={now[key]}
              icon={ICONS[key]}
              color={i + 1}
              current={key === current}
              // Side by side, moving between parts is not a step to go back through.
              replace={current !== undefined}
            />
          </li>
        ))}
      </ul>
      <p className="text-sm text-pretty text-slate-500">
        A group’s own settings, like its usual split or muting it, are in that group: the gear beside its tabs.
      </p>
    </nav>
  );
}

function Row({
  to,
  title,
  now,
  icon,
  color,
  current = false,
  replace = false,
}: {
  to: string;
  title: string;
  now: string;
  icon: ReactNode;
  color: number;
  current?: boolean;
  replace?: boolean;
}) {
  return (
    <Link
      to={to}
      replace={replace}
      aria-current={current ? 'page' : undefined}
      className="flex min-h-[68px] items-center gap-3.5 py-2 transition lg:rounded-xl lg:px-3 lg:hover:bg-slate-100 lg:aria-[current=page]:bg-track"
    >
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-xl text-on-person"
        style={{ background: `var(--person-${color})` }}
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          {icon}
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-tight font-semibold">{title}</span>
        <span className="block truncate text-sm text-slate-500">{now}</span>
      </span>
      <ChevronIcon className="size-5 text-slate-400 lg:hidden" />
    </Link>
  );
}

const ICONS: Record<Part | 'you', ReactNode> = {
  you: <path d="M20 21a8 8 0 0 0-16 0M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z" />,
  appearance: <path d="M12 3a9 9 0 1 0 0 18V3ZM12 3a9 9 0 0 1 0 18" />,
  notifications: <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20h4" />,
  adding: <path d="M12 5v14M5 12h14" />,
  dates: <path d="M4 6.5h16V20H4zM4 11h16M8 3.5v4M16 3.5v4" />,
  app: <path d="M7 3h10v18H7zM11 17.5h2" />,
};

const PUSH_SUMMARY: Record<PushState, string> = {
  on: 'On for this device',
  off: 'Off on this device',
  blocked: 'Blocked by this device',
  'needs-install': 'Install the app to turn on',
  unsupported: 'Not available here',
  unconfigured: 'Not set up yet',
};

function useNotificationSummary(): string {
  const [state, setState] = useState<PushState | null>(null);
  const { quiet } = useNotificationPrefs();
  useEffect(() => {
    let left = false;
        const look = () =>
      void pushState().then(
        (next) => !left && setState(next),
        () => !left && setState('unsupported'),
      );
    look();
    // On a laptop this row is beside the switch that changes it.
    window.addEventListener(PUSH_CHANGED, look);
    return () => {
      left = true;
      window.removeEventListener(PUSH_CHANGED, look);
    };
  }, []);
  // A space, not nothing: the row keeps its height while this is found out.
  if (state === null) return '\u00a0';
  return state === 'on' && quiet ? `${PUSH_SUMMARY.on}, quiet ${quiet.from} to ${quiet.to}` : PUSH_SUMMARY[state];
}

function AddingSettings() {
  const { autoLocation, setAutoLocation, startWithLastSplit, setStartWithLastSplit } = usePreferences();
  return (
    <Card>
      <Heading aside="this device">Adding expenses</Heading>
      <div className="mt-1 divide-y divide-slate-200">
        <SettingSwitch
          label="Attach location automatically"
          hint="Finds where you are when you add an expense, and gets more precise while the form is open. You can change or remove it before saving."
          checked={autoLocation}
          onChange={setAutoLocation}
        />
        <SettingSwitch
          label="Start with my last split"
          hint="A new expense starts the way you split the last one in that group. Off, it starts equally between everyone. If a group has a usual split, that always comes first."
          checked={startWithLastSplit}
          onChange={setStartWithLastSplit}
        />
      </div>
    </Card>
  );
}

function DateSettings() {
  const { displayDateFormat, inputDateFormat, setDisplayDateFormat, setInputDateFormat } = usePreferences();
  return (
    <Card className="space-y-4">
      <div>
        <Heading aside="this device">Dates</Heading>
        <p className="text-sm text-slate-500">Only how dates look to you. What is saved, and what everyone else sees, stays the same.</p>
      </div>
      <FormatChoice
        legend="In lists, history, comments and PDF exports"
        name="display-date"
        value={displayDateFormat}
        defaultValue={DEFAULT_DISPLAY_DATE_FORMAT}
        onChange={setDisplayDateFormat}
      />
      <FormatChoice
        legend="In the date box when adding an expense"
        name="input-date"
        value={inputDateFormat}
        defaultValue={DEFAULT_INPUT_DATE_FORMAT}
        onChange={setInputDateFormat}
      />
    </Card>
  );
}

function AppSettings() {
  const { user } = useAuth();
  const admin = useIsAdmin(user?.uid);
  return (
    <>
      <InstallSettings />
      <Link to="/about" className="flex min-h-14 items-center justify-between border-y border-slate-200 text-base font-semibold">
        <span>
          About Evenly
          <span className="block text-sm font-normal text-slate-500">Everything it does</span>
        </span>
        <ChevronIcon />
      </Link>
      {admin && (
        <Link to="/admin" className="flex min-h-14 items-center justify-between border-b border-slate-200 text-base font-semibold">
          <span>
            How Evenly is used
            <span className="block text-sm font-normal text-slate-500">Totals only, and only you see this</span>
          </span>
          <ChevronIcon />
        </Link>
      )}
      <p className="text-sm text-pretty text-slate-500">
        To see how many people use it, Evenly counts the days you open the app and the country of your time zone.
        That count has no name or email on it.
      </p>
    </>
  );
}

function FormatChoice({
  legend,
  name,
  value,
  defaultValue,
  onChange,
}: {
  legend: string;
  name: string;
  value: DateFormat;
  defaultValue: DateFormat;
  onChange: (format: DateFormat) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {DATE_FORMATS.map((format) => (
          <label
            key={format}
            className={`flex cursor-pointer items-center min-h-13 gap-2.5 rounded-xl px-3 py-2 text-base ring-inset transition ${
              value === format ? 'bg-white font-semibold ring-2 ring-brand-600' : 'bg-white ring-1 ring-slate-200 hover:ring-slate-400'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={format}
              checked={value === format}
              onChange={() => onChange(format)}
              className="size-4 accent-brand-600"
            />
            <span className="tabular min-w-0">
              {formatDate(SAMPLE, format)}
              {format === defaultValue && <span className="block text-xs font-normal text-slate-500">default</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
