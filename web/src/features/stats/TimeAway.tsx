import { useState } from 'react';
import { daysWithin, formatDate, type DateFormat, type TimeAway as Away, type TripDays } from '@app/shared';
import { Card, ErrorNote } from '../../components/ui.js';
import { ChevronIcon } from '../../components/Layout.js';
import { useAuth } from '../../hooks/useAuth.js';
import { SectionTitle, Stat } from '../insights/parts.js';
import { setIsTrip } from './tripChoices.js';

const days = (n: number): string => {
  const rounded = Math.round(n * 10) / 10;
  return `${rounded.toLocaleString(navigator.language)} ${rounded === 1 ? 'day' : 'days'}`;
};

/** Days spent on trips, and a way to put the guess about what was one right. */
export function TimeAway({
  away,
  all,
  period,
  periodName,
  names,
  dateFormat,
}: {
  away: Away;
  all: TripDays[];
  period: string | null;
  periodName: string;
  names: Record<string, string>;
  dateFormat: DateFormat;
}) {
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const groups = all.filter((g) => daysWithin(g, period).length > 0);
  if (groups.length === 0) return null;
  const longest = away.trips.reduce<TripDays | undefined>((best, t) => (best && best.days >= t.days ? best : t), undefined);

  const change = async (groupId: string, isTrip: boolean) => {
    if (!user) return;
    setError(null);
    try {
      await setIsTrip(user.uid, groupId, isTrip);
    } catch (err) {
      setError((err as Error).message || 'Could not save that.');
    }
  };

  return (
    <Card className="space-y-4">
      <SectionTitle title={`Time on trips · ${periodName}`} hint="From the first expense to the last, both days included." />
      {longest ? (
        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:gap-x-10">
          <Stat label="On trips" value={days(away.days)} />
          <Stat label={away.trips.length === 1 ? 'Trip' : 'Trips'} value={String(away.trips.length)} />
          {away.trips.length > 1 && (
            <>
              <Stat label="A trip, on average" value={days(away.averageDays)} />
              <div className="min-w-0">
                <Stat label="Longest" value={days(longest.days)} />
                <p className="line-clamp-2 text-sm break-words text-slate-500">{names[longest.groupId]}</p>
              </div>
            </>
          )}
        </dl>
      ) : (
        <p className="text-base text-slate-500">None of these groups looks like a trip.</p>
      )}
      <details className="group/which max-w-2xl">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-base font-semibold [&::-webkit-details-marker]:hidden">
          Which groups count as trips
          <ChevronIcon className="size-5 shrink-0 text-slate-400 transition group-open/which:rotate-90" />
        </summary>
        <p className="text-sm text-pretty text-slate-500">
          Anything longer than 45 days, or a single day, isn’t counted unless you tick it. Something paid more than a week
          before or after the rest, like a flight booked early, doesn’t make a trip longer.
        </p>
        <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">
          {groups.map((g) => (
            <li key={g.groupId}>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={g.isTrip}
                  onChange={(e) => void change(g.groupId, e.target.checked)}
                  className="size-5 shrink-0 accent-brand-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold break-words">{names[g.groupId]}</span>
                  <span className="block text-sm text-slate-500">
                    {formatDate(g.firstDate, dateFormat)}
                    {g.days > 1 && ` – ${formatDate(g.lastDate, dateFormat)}`}
                  </span>
                </span>
                <span className="tabular shrink-0 text-base font-semibold">{days(g.days)}</span>
              </label>
            </li>
          ))}
        </ul>
        <ErrorNote>{error}</ErrorNote>
      </details>
    </Card>
  );
}
