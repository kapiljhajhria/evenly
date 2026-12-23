import { useState, type FormEvent } from 'react';
import {
  checkPayTo, MAX_METHOD_DETAILS, MAX_METHOD_NAME, MAX_PAYMENT_METHODS, MAX_UPI_ID, type PaymentMethod,
} from '@app/shared';
import { Button, Card, CONTROL, ErrorNote, Field, Heading, Input, Loading, Panel } from '../../components/ui.js';
import { guessCurrency } from '../../lib/currencies.js';
import { removeMethod, saveMethod, setDefaultMethod, useMyPayments } from './prefs.js';

const UPI = 'UPI';
const OTHER = 'Something else';
const KINDS = [UPI, 'Bank transfer', 'PayPal', 'Wise', 'Revolut', 'Venmo', 'Cash App', 'Zelle', OTHER];

/** What to fill in, by kind. */
const EXAMPLES: Record<string, string> = {
  'Bank transfer': 'Name: Asha Rao\nAccount: 1234567890\nIFSC: HDFC0001234',
  PayPal: 'name@example.com',
  Wise: 'name@example.com',
  Revolut: '@name',
  Venmo: '@name',
  'Cash App': '$name',
  Zelle: 'name@example.com',
};

/** Every way you can be paid, and which one your groups see unless you say otherwise there. */
export function PaymentMethods({ uid }: { uid: string }) {
  const mine = useMyPayments();
  /** A method's id, 'new', or nothing open. */
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, change: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await change();
      setEditing(null);
    } catch (err) {
      setError((err as Error).message || 'Could not save that.');
    } finally {
      setBusy(null);
    }
  };
  const form = (method: PaymentMethod | null) => (
    <MethodForm
      method={method}
      busy={busy === 'form'}
      onCancel={() => setEditing(null)}
      onSave={(next) => void run('form', () => saveMethod(uid, mine, next))}
    />
  );

  return (
    <Card className="space-y-3">
      <div>
        <Heading>How people pay you</Heading>
        <p className="text-sm text-pretty text-slate-500">
          Private until someone owes you: only they can open these when settling up, not the whole group. They see one:
          your default, or another you pick in that group’s settings.
        </p>
      </div>
      {mine.loading ? (
        <Loading />
      ) : (
        <>
          {mine.methods.length > 0 && (
            <ul className="divide-y divide-slate-200 border-y border-slate-200">
              {mine.methods.map((method) => (
                <li key={method.id} className="py-3">
                  {editing === method.id ? (
                    form(method)
                  ) : (
                    <>
                      <p className="flex items-center gap-2 text-base font-semibold">
                        <span className="min-w-0 break-words">{method.name}</span>
                        {method.id === mine.defaultId && mine.methods.length > 1 && (
                          <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-sm text-emerald-800">Default</span>
                        )}
                      </p>
                      <p className="text-sm break-words whitespace-pre-line text-slate-600">{method.details}</p>
                      <div className="-mb-2 flex flex-wrap gap-x-5">
                        {method.id !== mine.defaultId && (
                          <TextButton disabled={busy !== null} onClick={() => void run(method.id, () => setDefaultMethod(uid, mine, method.id))}>
                            Make default
                          </TextButton>
                        )}
                        <TextButton disabled={busy !== null} label={`Edit ${method.name}`} onClick={() => setEditing(method.id)}>
                          Edit
                        </TextButton>
                        <TextButton
                          disabled={busy !== null}
                          label={`Remove ${method.name}`}
                          onClick={() => void run(method.id, () => removeMethod(uid, mine, method.id))}
                        >
                          Remove
                        </TextButton>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editing === 'new' ? (
            <Panel>{form(null)}</Panel>
          ) : (
            mine.methods.length < MAX_PAYMENT_METHODS && (
              <Button variant="secondary" onClick={() => setEditing('new')}>
                {mine.methods.length === 0 ? 'Add a way to be paid' : 'Add another'}
              </Button>
            )
          )}
          <ErrorNote>{error}</ErrorNote>
        </>
      )}
    </Card>
  );
}

function TextButton({ label, disabled, onClick, children }: { label?: string; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 text-base font-semibold text-brand-600 underline underline-offset-4 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function MethodForm({
  method,
  busy,
  onSave,
  onCancel,
}: {
  method: PaymentMethod | null;
  busy: boolean;
  onSave: (method: PaymentMethod) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState(() =>
    method ? (KINDS.includes(method.name) ? method.name : OTHER) : guessCurrency() === 'INR' ? UPI : 'Bank transfer',
  );
  const [name, setName] = useState(kind === OTHER ? (method?.name ?? '') : '');
  const [details, setDetails] = useState(method?.details ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const checked = checkPayTo({ kind: kind === UPI ? 'upi' : 'other', name: kind === OTHER ? name : kind, details });
    if ('error' in checked) return setError(checked.error);
    setError(null);
    onSave({ id: method?.id ?? crypto.randomUUID(), ...checked.payTo });
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Paid by">
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={`min-h-12 ${CONTROL}`}>
          {KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </Field>
      {kind === OTHER && (
        <Field label="What it’s called">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_METHOD_NAME} required />
        </Field>
      )}
      {kind === UPI ? (
        <Field label="Your UPI ID" hint="Shown only in groups kept in rupees.">
          <Input
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="name@bank"
            maxLength={MAX_UPI_ID}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            required
          />
        </Field>
      ) : (
        <Field label="Your details" hint="One on each line, so each can be copied by itself. Never a PIN, password or card number.">
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={EXAMPLES[kind] ?? ''}
            maxLength={MAX_METHOD_DETAILS}
            rows={kind === 'Bank transfer' ? 4 : 2}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            className={`py-3 ${CONTROL}`}
          />
        </Field>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <Button type="submit" busy={busy}>Save</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
