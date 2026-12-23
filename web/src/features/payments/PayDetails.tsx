import { useState } from 'react';
import { detailLines, type PayTo } from '@app/shared';
import { Button } from '../../components/ui.js';
import { useMoney } from '../../lib/money.js';

/**
 * What to type into a payment app, ready to copy.
 *
 * Deliberately not a `upi://pay` link: NPCI has UPI apps refuse payments to a
 * personal UPI ID that another app or website opened (circular OC-76A), and
 * they report it as "you have exceeded the bank limit", whatever the amount.
 * The same payment goes through when the ID is entered in the app itself.
 */
export function PayDetails({ payTo, name, amountPaise }: { payTo: PayTo; name: string; amountPaise: number }) {
  const money = useMoney();
  return (
    <div className="space-y-3 rounded-xl bg-emerald-50 p-3.5 text-emerald-900">
      <p className="text-sm text-pretty">
        {payTo.kind === 'upi'
          ? `Copy ${name}'s UPI ID, then in GPay, PhonePe or any UPI app choose to pay a UPI ID and paste it. Check the name it shows before you pay.`
          : `${name}'s details for ${payTo.name}. Copy them into the app you pay with, and check the name it shows before you pay.`}
      </p>
      <dl className="space-y-2">
        {detailLines(payTo).map((line, i) => (
          <CopyRow key={i} label={line.label} shown={line.value} value={line.value} />
        ))}
        <CopyRow label="Amount" shown={money(amountPaise)} value={money.plain(amountPaise)} />
      </dl>
      <p className="text-sm text-pretty">Once it has gone through, come back and tap Record as paid.</p>
    </div>
  );
}

function CopyRow({ label, shown, value }: { label: string; shown: string; value: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      // Some in-app browsers refuse; the value is selectable instead.
      setState('failed');
    }
  };
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-sm">{label}</dt>
        <dd className="tabular text-lg leading-tight font-bold break-all select-all">{shown}</dd>
      </div>
      <dd className="shrink-0" aria-live="polite">
        <Button variant="secondary" onClick={() => void copy()} aria-label={`Copy ${label}${state === 'copied' ? ': copied' : ''}`}>
          {state === 'copied' ? 'Copied' : state === 'failed' ? 'Hold to copy' : 'Copy'}
        </Button>
      </dd>
    </div>
  );
}
