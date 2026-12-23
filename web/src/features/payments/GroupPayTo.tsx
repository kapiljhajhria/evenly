import { useState } from 'react';
import { Link } from 'react-router';
import { PAY_TO_NOTHING, worksIn, type PaymentMethod } from '@app/shared';
import { Card, ErrorNote, Heading } from '../../components/ui.js';
import { setGroupMethod, useMyPayments } from './prefs.js';

const DEFAULT = 'default';
const summary = (method: PaymentMethod): string => method.details.split('\n').join(', ');

/** Which of your payment methods people who owe you in this group see. */
export function GroupPayTo({ uid, groupId, currency }: { uid: string; groupId: string; currency: string }) {
  const mine = useMyPayments();
  const [error, setError] = useState<string | null>(null);
  if (mine.loading) return null;

  const usual = mine.methods.find((m) => m.id === mine.defaultId);
  // One that was removed since falls back to the default, here as in payToIn.
  const saved = mine.groups[groupId];
  const value = saved === PAY_TO_NOTHING || mine.methods.some((m) => m.id === saved) ? saved! : DEFAULT;
  const change = async (choice: string) => {
    setError(null);
    try {
      await setGroupMethod(uid, mine, groupId, choice === DEFAULT ? null : choice);
    } catch (err) {
      setError((err as Error).message || 'Could not change this.');
    }
  };

  const options = usual
    ? [
        {
          value: DEFAULT,
          label: `Your default: ${usual.name}`,
          hint: worksIn(usual, currency) ? summary(usual) : 'UPI only moves rupees, so nothing is shown here.',
        },
        ...mine.methods
          .filter((m) => m.id !== usual.id && worksIn(m, currency))
          .map((m) => ({ value: m.id, label: m.name, hint: summary(m) })),
        { value: PAY_TO_NOTHING, label: 'Nothing', hint: 'They’ll be told to ask you.' },
      ]
    : [];

  return (
    <Card className="space-y-2">
      <Heading aside="only you">How this group pays you</Heading>
      <p className="text-sm text-pretty text-slate-500">
        Only someone who owes you here can open it, once half the group has ticked that their expenses are in.
      </p>
      {usual ? (
        <fieldset>
          <legend className="sr-only">What people who owe you in this group see</legend>
          {options.map((option) => (
            <label key={option.value} className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
              <input
                type="radio"
                name="pay-to"
                checked={value === option.value}
                onChange={() => void change(option.value)}
                className="size-5 shrink-0 accent-brand-600"
              />
              <span className="min-w-0">
                <span className="block text-base font-semibold break-words">{option.label}</span>
                <span className="line-clamp-2 text-sm break-words text-slate-500">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-pretty text-slate-500">Nothing yet, so people who owe you will have to ask how to pay you.</p>
      )}
      <Link to="/profile" className="inline-flex min-h-11 items-center text-base font-semibold text-brand-600 underline underline-offset-4">
        {usual ? 'Add or change methods' : 'Add a way to be paid'}
      </Link>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
