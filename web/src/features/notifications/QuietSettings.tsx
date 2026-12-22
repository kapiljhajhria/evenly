import { DEFAULT_QUIET } from '@app/shared';
import { SettingSwitch } from '../../components/SettingRow.js';
import { ErrorNote, Field, Input } from '../../components/ui.js';
import { useMyGroups } from '../../hooks/useMyGroups.js';
import { setMuted, setQuiet, useNotificationPrefs } from './prefs.js';

type Act = (key: string, work: () => Promise<unknown>) => Promise<void>;

/** When not to be told, and which groups not to hear from. */
export function QuietSettings({ uid, act }: { uid: string; act: Act }) {
  const { quiet, mutedGroups = [] } = useNotificationPrefs();
  const { groups } = useMyGroups(uid);
  const muted = groups.filter(({ group }) => mutedGroups.includes(group.id));

  const change = (part: { from?: string; to?: string }) => {
    const next = { from: quiet?.from ?? DEFAULT_QUIET.from, to: quiet?.to ?? DEFAULT_QUIET.to, ...part };
    // A time box is empty for a moment while it is being retyped.
    if (next.from && next.to) void act('quiet', () => setQuiet(uid, next));
  };

  return (
    <div className="divide-y divide-slate-200 border-b border-slate-200">
      <div>
        <SettingSwitch
          label="Quiet hours"
          hint="Nothing arrives in between. It waits, and reaches you when they end."
          checked={Boolean(quiet)}
          onChange={(on) => void act('quiet', () => setQuiet(uid, on ? DEFAULT_QUIET : null))}
        />
        {quiet && (
          <div className="settle-in space-y-2 pb-4">
            <div className="grid max-w-sm grid-cols-2 gap-3">
              <Field label="From">
                <Input type="time" value={quiet.from} onChange={(e) => change({ from: e.target.value })} />
              </Field>
              <Field label="Until">
                <Input type="time" value={quiet.to} onChange={(e) => change({ to: e.target.value })} />
              </Field>
            </div>
            {quiet.from === quiet.to && <ErrorNote>Pick two different times, or nothing is held back.</ErrorNote>}
          </div>
        )}
      </div>
      <div className="py-3">
        <p className="text-base font-semibold">Muted groups</p>
        {muted.length === 0 ? (
          <p className="text-sm text-pretty text-slate-500">None. To mute one, open it and tap the gear beside its tabs.</p>
        ) : (
          <ul>
            {muted.map(({ group }) => (
              <li key={group.id} className="flex min-h-12 items-center justify-between gap-3">
                <span className="min-w-0 truncate text-base">{group.name}</span>
                <button
                  type="button"
                  onClick={() => void act('mute', () => setMuted(uid, group.id, false))}
                  aria-label={`Unmute ${group.name}`}
                  className="min-h-11 shrink-0 text-base font-semibold underline underline-offset-4"
                >
                  Unmute
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
