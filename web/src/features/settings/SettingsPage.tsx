import type { DateFormat } from '@app/shared';
import { DATE_FORMATS, DEFAULT_DISPLAY_DATE_FORMAT, DEFAULT_INPUT_DATE_FORMAT, formatDate } from '@app/shared';
import { Link } from 'react-router';
import { AppShell, ChevronIcon } from '../../components/Layout.js';
import { Card, Heading, Switch } from '../../components/ui.js';
import { usePreferences } from '../../stores/preferences.js';
import { NotificationsCard } from '../notifications/NotificationsCard.js';
import { InstallSettings } from '../install/InstallCard.js';
import { AppearanceCard } from './AppearanceCard.js';

/** A fixed sample, so every option shows the same day and is easy to compare. */
const SAMPLE = '2026-08-15';

export function SettingsPage() {
  const {
    displayDateFormat, inputDateFormat, setDisplayDateFormat, setInputDateFormat, autoLocation, setAutoLocation,
  } = usePreferences();

  return (
    <AppShell title="Settings" back="/">
      <AppearanceCard />
      <NotificationsCard />

      <Card>
        <Heading>Adding expenses</Heading>
        <label className="mt-2 flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block text-base font-semibold">Attach location automatically</span>
            <span className="block text-sm text-pretty text-slate-500">
              When you add an expense, your current location is found and attached, getting more precise while the
              form is open. You can still change or remove it before saving. This device only.
            </span>
          </span>
          <Switch checked={autoLocation} onChange={setAutoLocation} label="Attach location automatically" />
        </label>
      </Card>

      <Card className="space-y-4">
        <div>
          <Heading>Dates</Heading>
          <p className="text-sm text-slate-500">
            Only changes how dates look on this device. What is saved, and what everyone else sees, stays the same.
          </p>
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

      <InstallSettings />
      <Link
        to="/about"
        className="flex min-h-14 items-center justify-between border-y border-slate-200 text-base font-semibold"
      >
        <span>
          About Evenly
          <span className="block text-sm font-normal text-slate-500">Everything it does</span>
        </span>
        <ChevronIcon />
      </Link>
    </AppShell>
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
