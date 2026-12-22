import { useEffect, useState } from 'react';
import type { NotificationKind } from '@app/shared';
import { NOTIFICATION_KINDS, wants } from '@app/shared';
import { SettingSwitch } from '../../components/SettingRow.js';
import { Button, Card, ErrorNote, Heading } from '../../components/ui.js';
import { useAuth } from '../../hooks/useAuth.js';
import { setKind, useNotificationPrefs } from './prefs.js';
import { QuietSettings } from './QuietSettings.js';
import { currentEnv, disablePush, enablePush, pushState, sendTestNotification, type PushState } from './push.js';
import {
  beforeTapHint,
  blockedHelp,
  installHelp,
  nothingArrivedHelp,
  unsupportedHelp,
  type NotificationEnv,
} from './help.js';

const KIND_LABELS: Record<NotificationKind, { label: string; hint: string }> = {
  expenses: { label: 'New expenses', hint: 'Someone adds an expense you are part of' },
  payments: { label: 'Payments', hint: 'Someone pays you, or records you paying' },
  confirmations: { label: 'Please confirm', hint: 'Someone thinks you paid for something' },
  deletions: { label: 'Deletions', hint: 'An expense you are in is deleted' },
  comments: { label: 'Comments', hint: 'On expenses you are in or have commented on' },
  groups: { label: 'Group updates', hint: 'A group closing soon, closed or reopened' },
  digest: { label: 'Weekly summary', hint: 'Monday morning: what was added last week, and where you stand' },
};

/** Settings → Notifications for this device, plus what to be told about. */
export function NotificationsCard() {
  const { user } = useAuth();
  const [state, setState] = useState<PushState | null>(null);
  const prefs = useNotificationPrefs();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [env, setEnv] = useState<NotificationEnv | null>(null);

  useEffect(() => {
    void pushState().then(setState, () => setState('unsupported'));
    void currentEnv().then(setEnv);
  }, []);

  

  if (!user || state === null || env === null) return null;
  const hint = beforeTapHint(env);
  const install = installHelp(env);

  const act = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    setTestResult(null);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message || 'That did not work. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="space-y-4">
      <div>
        <Heading>Notifications</Heading>
        <p className="text-sm text-slate-500">
          Only about things that involve you. Per device — turn it on on each phone or laptop you use.
        </p>
      </div>

      {state === 'unconfigured' && (
        <p className="text-sm text-slate-600">Notifications are not set up for this build of the app yet.</p>
      )}
      {state === 'unsupported' && <p className="text-sm text-pretty text-slate-600">{unsupportedHelp(env)}</p>}
      {state === 'needs-install' && (
        <div className="space-y-2 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900">
          <p className="text-base font-bold">{install.title}</p>
          <ol className="list-decimal space-y-1 pl-5">
            {install.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="text-sm">{install.note}</p>
        </div>
      )}
      {state === 'blocked' && (
        <div className="space-y-1 rounded-xl bg-red-50 p-3.5 text-sm text-red-900">
          <p className="text-base font-bold">Notifications are blocked for Evenly</p>
          <p className="text-pretty">{blockedHelp(env)}</p>
        </div>
      )}
      {state === 'off' && (
        <>
          {hint && <p className="text-sm text-pretty text-slate-500">{hint}</p>}
          <Button
            type="button"
            className="w-full"
            busy={busy === 'enable'}
            onClick={() =>
              // No await before enablePush: iOS needs the tap to still be "live"
              // when the permission prompt is requested.
              void act('enable', async () => setState(await enablePush(user.uid)))
            }
          >
            Turn on notifications on this device
          </Button>
        </>
      )}

      {state === 'on' && (
        <>
          <p className="flex items-center gap-2 text-base font-semibold text-emerald-700">
            <span aria-hidden className="size-2.5 rounded-full bg-emerald-600" /> On for this device
          </p>
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {NOTIFICATION_KINDS.map((kind) => (
              <li key={kind}>
                                <SettingSwitch
                  label={KIND_LABELS[kind].label}
                  hint={KIND_LABELS[kind].hint}
                  checked={wants(prefs, kind)}
                  onChange={(on) => void act(`pref-${kind}`, () => setKind(user.uid, kind, on))}
                />
              </li>
            ))}
          </ul>
                    <QuietSettings uid={user.uid} act={act} />
          <p className="text-sm text-slate-500">These choices apply to all your devices.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              busy={busy === 'test'}
              onClick={() =>
                void act('test', async () => {
                  const { data } = await sendTestNotification({});
                  setTestResult(
                    data.devices > 0
                      ? `Sent to ${data.devices} device${data.devices === 1 ? '' : 's'}. It should arrive in a few seconds. ${nothingArrivedHelp(env)}`
                      : 'No devices are registered yet.',
                  );
                })
              }
            >
              Send a test notification
            </Button>
            <Button
              type="button"
              variant="ghost"
              busy={busy === 'disable'}
              onClick={() =>
                void act('disable', async () => {
                  await disablePush(user.uid);
                  setState(await pushState());
                })
              }
            >
              Turn off on this device
            </Button>
          </div>
          {testResult && <p className="text-sm text-slate-600">{testResult}</p>}
        </>
      )}
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

/** Mounted at the app root: keeps this device's token fresh on every start. */
export function PushRefresher() {
  const { user } = useAuth();
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    void import('./push.js').then(({ refreshPush }) => refreshPush(uid)).catch(() => undefined);
  }, [uid]);
  return null;
}
