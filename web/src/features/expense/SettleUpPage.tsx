import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { allInSummary, localDateString, localTimeString, paymentPlan, payToIn, type PayTo } from '@app/shared';
import { useAuth } from '../../hooks/useAuth.js';
import { OFFLINE_HINT, useOnline } from '../../hooks/useOnline.js';
import { useGroup, useMembers } from '../../hooks/useGroup.js';
import { useDirectDebts } from '../../hooks/useDebts.js';
import { celebrate } from '../moments/moments.js';
import { addSettlement } from './api.js';
import { ChevronIcon, AppShell } from '../../components/Layout.js';
import {
  Button, Card, CONTROL, EmptyState, ErrorNote, Field, FullPageSpinner, Heading, Input,
} from '../../components/ui.js';
import { usePersonStyle } from '../../components/people.js';
import { paymentWarning } from './payment.js';
import { PayDetails } from '../payments/PayDetails.js';
import { getPayTo, useMyPayments } from '../payments/prefs.js';
import { PaymentAmountField } from './PaymentAmountField.js';
import { emptyRow, parseRows, type PartRow } from './parts.js';
import { ReceiptField } from '../receipt/ReceiptPicker.js';
import type { EncodedReceipt } from '../receipt/encode.js';
import { pendingFor, queuePicked } from '../receipt/queue.js';
import { useMoney } from '../../lib/money.js';

const SELECT_CLASS = `min-h-12 ${CONTROL}`;

/**
 * Settlements are trust-based: you pay outside the app, then record
 * it here. Nobody approves it — but recording is deliberately two taps, with
 * a plain question in between, because a payment recorded by mistake (a new
 * joiner exploring the app, say) moves the balances for everyone.
 *
 * Any member may record any payment between any two members — a friend
 * paying another friend, or a part-payment — not only the suggested ones.
 * Each is a normal settlement expense, so once every payment is recorded
 * the balances net to exactly zero.
 */
export function SettleUpPage() {
  const money = useMoney();
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, loading } = useGroup(groupId);
  const { members } = useMembers(groupId);
  const { debts } = useDirectDebts(groupId, group);
  const upi = money.currency === 'INR';
  const myPayments = useMyPayments();
  const [busy, setBusy] = useState<string | null>(null);
  /** Which suggestion (or 'custom') is showing its "has this been paid?" question. */
  const [confirming, setConfirming] = useState<string | null>(null);
  /** Payment details asked for so far, by member id; null when they have none to show. */
  const [payToOf, setPayToOf] = useState<Record<string, PayTo | null>>({});
  const online = useOnline();
  const [error, setError] = useState<string | null>(null);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<PartRow[]>([emptyRow()]);
  const [note, setNote] = useState('');
  const [receipts, setReceipts] = useState<EncodedReceipt[]>([]);

  const myMemberId = members.find((m) => m.uid === user?.uid)?.id ?? null;
  const balances = group?.balances ?? {};
  const simplify = group?.simplifyDebts === true;
  const plan = useMemo(() => paymentPlan({ balances, debts, simplify }), [balances, debts, simplify]);
  const involvesMe = (t: { from: string; to: string }) => t.from === myMemberId || t.to === myMemberId;
  const mine = plan.filter(involvesMe);
  const others = plan.filter((t) => !involvesMe(t));
  const allIn = allInSummary(members);

  if (loading) return <FullPageSpinner />;
  if (!group || !groupId || !user) return null;

  const nameOf = (memberId: string): string => {
    if (memberId === myMemberId) return 'You';
    return members.find((m) => m.id === memberId)?.name ?? 'Someone';
  };
  const { amountPaise, parts, error: partsError } = parseRows(rows, money);
  const warning =
    from && to && from !== to && amountPaise > 0
      ? paymentWarning({ balances, debts, simplify, money }, from, to, amountPaise, nameOf)
      : null;
  const canRecord =
    from !== '' && to !== '' && from !== to && amountPaise > 0 && partsError === null && busy === null && online;

  const record = async (
    key: string,
    payer: string,
    receiver: string,
    paise: number,
    text?: string,
    breakdown?: typeof parts,
    files: EncodedReceipt[] = [],
  ) => {
    setBusy(key);
    setError(null);
    try {
      const pending = pendingFor(files);
      // Recorded by someone other than the receiver: the receiver gets a
      // "Got it" to confirm it arrived. Unclaimed receiver: nobody to ask.
      const receiverUid = members.find((m) => m.id === receiver)?.uid ?? null;
      const settlementId = await addSettlement({
        groupId,
        fromMemberId: payer,
        toMemberId: receiver,
        amountPaise: paise,
        parts: breakdown ?? null,
        // Local, not UTC: toISOString() would record yesterday between
        // midnight and 05:30 IST.
        date: localDateString(),
        time: localTimeString(),
        createdBy: user.uid,
        note: text,
        receipts: pending,
        unconfirmed: receiverUid !== null && receiverUid !== user.uid,
      });
      await queuePicked(user.uid, groupId, settlementId, files, pending);
            // Is that one of the suggested payments, in full? Then say how many are left.
      const clears = plan.some((t) => t.from === payer && t.to === receiver && t.amountPaise === paise);
      const left = plan.length - 1;
      const allEven = clears && left === 0;
      celebrate({
        scene: allEven ? 'even' : 'payment',
        title: allEven ? 'Everyone is even.' : `${nameOf(payer)} paid ${receiver === myMemberId ? 'you' : nameOf(receiver)}`,
        amount: money(paise),
        note: allEven ? `Nothing left to settle in ${group.name}` : clears ? `${left} ${left === 1 ? 'payment' : 'payments'} to go` : 'Payment recorded',
        entryId: settlementId,
        between: [payer, receiver],
        members,
        me: myMemberId,
      });
      navigate(`/group/${groupId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
      setConfirming(null);
    }
  };

  const showPayTo = async (memberId: string) => {
    setBusy(`pay-${memberId}`);
    setError(null);
    try {
      const { data } = await getPayTo({ groupId, memberId });
      setPayToOf((known) => ({ ...known, [memberId]: data.payTo }));
    } catch (err) {
      setError((err as Error).message || 'Could not get their payment details.');
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canRecord) return;
    // First submit asks; the second, from the question's own button, records.
    if (confirming !== 'custom') {
      setConfirming('custom');
      return;
    }
    void record('custom', from, to, amountPaise, note, parts, receipts);
  };

  /** Pre-fill the form from a suggestion, to record part of it. */
  const prefill = (payer: string, receiver: string, paise: number) => {
    setConfirming(null);
    setFrom(payer);
    setTo(receiver);
    setRows([{ amountRaw: money.input(paise), note: '' }]);
    document.getElementById('record-payment')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /** "Has Mihir already paid kapil ₹2,384.34?" — reads right for "You" too. */
  const question = (payer: string, receiver: string, paise: number): string =>
    payer === myMemberId
      ? `Have you already paid ${nameOf(receiver)} ${money(paise)}?`
      : `Has ${nameOf(payer)} already paid ${receiver === myMemberId ? 'you' : nameOf(receiver)} ${money(paise)}?`;

  const suggestion = (transfer: { from: string; to: string; amountPaise: number }) => {
    const key = `${transfer.from}-${transfer.to}`;
    const asking = confirming === key;
    const receiver = members.find((m) => m.id === transfer.to);
    // Undefined until asked for.
    const iPay = transfer.from === myMemberId;
    const payTo = !iPay ? undefined : receiver?.uid === null ? null : payToOf[transfer.to];
    const canAsk = iPay && payTo === undefined && allIn.ready;
    return (
      <li key={key} className="space-y-3 border-t border-slate-200 py-4 first:border-t-0 first:pt-0">
          <DebtBar
            from={transfer.from}
            fromName={members.find((m) => m.id === transfer.from)?.name ?? 'Someone'}
            text={`${nameOf(transfer.from)} ${transfer.from === myMemberId ? 'owe' : 'owes'} ${
              transfer.to === myMemberId ? 'you' : nameOf(transfer.to)
            }`}
            amount={money(transfer.amountPaise)}
          />
          {payTo && (
            <PayDetails payTo={payTo} name={receiver?.name ?? 'them'} amountPaise={transfer.amountPaise} />
          )}
          {iPay && payTo === undefined && !allIn.ready && (
            <p className="text-sm text-pretty text-slate-600">
              How to pay {receiver?.name ?? 'them'} shows here once {allIn.needed} of {allIn.joined.length} people have{' '}
              <Link to={`/group/${groupId}`} className="font-medium underline underline-offset-2">
                ticked that their expenses are in
              </Link>
              . So far {allIn.confirmed.length} {allIn.confirmed.length === 1 ? 'has' : 'have'}.
            </p>
          )}
          {payTo === null && receiver && (
            <p className="text-sm text-pretty text-slate-600">
              {receiver.uid === null
                ? `${receiver.name} hasn’t joined yet, so there are no payment details here.`
                : `${receiver.name} hasn’t added a way to be paid in this group.`}{' '}
              Ask them for a payment method and the details, pay them, then tap Record as paid.
            </p>
          )}
          {!asking && (
            <div className="flex flex-wrap gap-2">
              {canAsk && (
                <button
                  type="button"
                  disabled={busy !== null || !online}
                  aria-busy={busy === `pay-${transfer.to}`}
                  onClick={() => void showPayTo(transfer.to)}
                  className="inline-flex min-h-12 min-w-0 flex-1 items-center justify-center rounded-btn bg-emerald-600 px-4 text-base font-bold break-words text-on-tone hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === `pay-${transfer.to}` ? 'Getting details…' : `How to pay ${receiver?.name ?? 'them'}`}
                </button>
              )}
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy !== null || !online}
                onClick={() => setConfirming(key)}
              >
                Record as paid
              </Button>
              <button
                type="button"
                onClick={() => prefill(transfer.from, transfer.to, transfer.amountPaise)}
                aria-label="Record a different amount, or add a screenshot"
                className={`min-h-12 text-base font-semibold text-brand-600 underline underline-offset-4 ${canAsk ? 'w-full' : 'flex-1'}`}
              >
                Edit, add screenshot
              </button>
            </div>
          )}
          {asking && (
            <ConfirmRecord
              question={question(transfer.from, transfer.to, transfer.amountPaise)}
              busy={busy === key}
              onYes={() => void record(key, transfer.from, transfer.to, transfer.amountPaise)}
              onNo={() => setConfirming(null)}
            />
          )}
      </li>
    );
  };

  return (
    <AppShell title="Settle up" back={`/group/${groupId}`} members={members} me={myMemberId}>
      <div className="space-y-1">
        <p className="text-sm text-pretty text-slate-600">
          This page is for payments that have <span className="font-medium text-slate-900">already been made</span>{' '}
          — {upi ? 'over UPI' : 'by bank transfer'}, in cash, however. Recording one moves no money; it just marks that debt as paid.
        </p>
        {simplify && (
          <p className="text-sm text-pretty text-slate-500">
            Fewest payments is on for this group, so a payment may go to someone you did not deal with directly.{' '}
            <Link to={`/group/${groupId}`} className="text-brand-600 underline underline-offset-2">
              Who owes whom
            </Link>{' '}
            on the group page has the direct picture.
          </p>
        )}
      </div>

      <ErrorNote>{error}</ErrorNote>
      {!online && <p className="text-sm text-slate-500">{OFFLINE_HINT}</p>}

      {group.status !== 'active' ? (
        <EmptyState title="This group is closed" body="Closed groups are read-only." />
      ) : (
        <>
          {plan.length === 0 ? (
            <EmptyState title="Nothing to settle" body="Everyone is square in this group." />
          ) : (
            <div className="space-y-4">
              {allIn.everyone ? (
                <p className="rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-pretty text-emerald-800">
                  Everyone has confirmed their expenses are in.
                </p>
              ) : (
                <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-pretty text-amber-900">
                  <span className="font-bold">Before anyone pays:</span> check with the group that every expense has
                  been added. A payment made before the last bill goes in can mean paying twice, or chasing money back.{' '}
                  {allIn.joined.length > 0 && (
                    <>
                      So far{' '}
                      <Link to={`/group/${groupId}`} className="font-medium underline underline-offset-2">
                        {allIn.confirmed.length} of {allIn.joined.length}
                      </Link>{' '}
                      have ticked that theirs are in.
                    </>
                  )}
                </p>
              )}
              {!myPayments.loading && mine.some((t) => t.to === myMemberId) && payToIn(myPayments, groupId, money.currency) === null && (
                <p className="px-1 text-sm text-pretty text-slate-500">
                  People who owe you see no way to pay you here.{' '}
                  <Link
                    to={myPayments.methods.length > 0 ? `/group/${groupId}/settings` : '/profile'}
                    className="text-brand-600 underline underline-offset-2"
                  >
                    {myPayments.methods.length > 0 ? 'Choose what they see' : 'Add how you’d like to be paid'}
                  </Link>
                </p>
              )}
              <div className="space-y-3">
                <Heading>{mine.length > 0 ? 'Your payments' : 'Nothing for you to pay or receive right now'}</Heading>
                {mine.length > 0 && <ul>{mine.map(suggestion)}</ul>}
              </div>

              {others.length > 0 && (
                <details className="group/others border-t border-slate-200">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-base [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="font-semibold">
                        Between other members · {others.length}
                      </span>
                      <span className="block text-sm text-slate-500">Record one only if you know it happened.</span>
                    </span>
                    <ChevronIcon className="size-5 shrink-0 text-slate-400 transition group-open/others:rotate-90" />
                  </summary>
                  <ul className="pt-2">{others.map(suggestion)}</ul>
                </details>
              )}
            </div>
          )}

          <Card className="space-y-4">
            <div id="record-payment" className="scroll-mt-20">
              <Heading>Record a different payment</Heading>
              <p className="text-sm text-slate-500">
                Any payment between any two people in the group, full or partial.
              </p>
            </div>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Who paid">
                  <select
                    value={from}
                    onChange={(e) => {
                      setConfirming(null);
                      setFrom(e.target.value);
                      if (e.target.value === to) setTo('');
                    }}
                    className={SELECT_CLASS}
                    required
                  >
                    <option value="">Choose…</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.id === myMemberId ? ' (you)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Paid to">
                  <select
                    value={to}
                    onChange={(e) => {
                      setConfirming(null);
                      setTo(e.target.value);
                    }}
                    className={SELECT_CLASS}
                    required
                  >
                    <option value="">Choose…</option>
                    {members
                      .filter((m) => m.id !== from)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                          {m.id === myMemberId ? ' (you)' : ''}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>
              <PaymentAmountField
                rows={rows}
                onChange={(next) => {
                  setConfirming(null);
                  setRows(next);
                }}
              />
              <Field label="Note" hint="Optional. Shown instead of “Settled up”.">
                <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={upi ? 'UPI, cash…' : 'Bank transfer, cash…'} />
              </Field>
              <ReceiptField value={receipts} onChange={setReceipts} />
              {warning && <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-800">{warning}</p>}
              {confirming === 'custom' && from && to ? (
                <ConfirmRecord
                  question={question(from, to, amountPaise)}
                  busy={busy === 'custom'}
                  onYes={() => void record('custom', from, to, amountPaise, note, parts, receipts)}
                  onNo={() => setConfirming(null)}
                />
              ) : (
                <Button type="submit" variant="secondary" disabled={!canRecord} className="w-full">
                  Record this payment
                </Button>
              )}
            </form>
          </Card>
        </>
      )}
    </AppShell>
  );
}

/** One debt as a full bar in the colour of whoever owes it. */
function DebtBar({ from, fromName, text, amount }: { from: string; fromName: string; text: string; amount: string }) {
  const style = usePersonStyle()(from, fromName);
  return (
    <p className="flex min-h-[78px] flex-col justify-between rounded-xl px-3.5 py-3" style={style}>
      <span className="text-base leading-tight font-semibold break-words">{text}</span>
      <span className="tabular text-[27px] leading-none font-bold">{amount}</span>
    </p>
  );
}

/**
 * The one question between tapping Record and a changed balance. "Yes" is the
 * only primary button on the page, and it only appears here.
 */
function ConfirmRecord({
  question,
  busy,
  onYes,
  onNo,
}: {
  question: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl bg-amber-50 p-3.5">
      <div>
        <p className="text-base font-bold text-amber-950">{question}</p>
        <p className="mt-0.5 text-sm text-pretty text-amber-900">
          Only record it if the money has actually been sent. Recorded by mistake? It can be deleted from the expense
          list.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onNo}>
          Not yet
        </Button>
        <Button type="button" busy={busy} onClick={onYes}>
          Yes, it’s paid
        </Button>
      </div>
    </div>
  );
}
