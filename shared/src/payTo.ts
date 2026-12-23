/**
 * How a person can be paid. They keep a list only they can read
 * (users/{uid}/settings/payments), with one as the default and, where they
 * want, another one or none for a particular group. The getPayTo function
 * shows the one that applies to someone who has to pay them, and nobody else.
 */
import { isValidUpiId, normalizeUpiId } from './upi.js';

export const MAX_PAYMENT_METHODS = 10;
export const MAX_METHOD_NAME = 30;
export const MAX_METHOD_DETAILS = 300;
/** In `groups`: show nothing in that one. */
export const PAY_TO_NOTHING = 'none';

/** What someone paying them sees. `details` is a UPI ID, or free text with one detail on each line. */
export interface PayTo {
  kind: 'upi' | 'other';
  /** "UPI", "PayPal", "Bank transfer". */
  name: string;
  details: string;
}

export interface PaymentMethod extends PayTo {
  id: string;
}

export interface PaymentPrefs {
  methods: PaymentMethod[];
  /** Always one of `methods`, unless there are none. */
  defaultId: string | null;
  /** By group id: a method's id, or PAY_TO_NOTHING. Groups not here use the default. */
  groups: Record<string, string>;
}

export const NO_PAYMENTS: PaymentPrefs = { methods: [], defaultId: null, groups: {} };

/** A UPI ID saved on the profile before there were payment methods, as one. */
export const fromUpiId = (upiId: string): PaymentPrefs => ({
  methods: [{ id: 'upi', kind: 'upi', name: 'UPI', details: upiId }],
  defaultId: 'upi',
  groups: {},
});

/** Tidied up, or what is wrong with it. */
export function checkPayTo(input: PayTo): { payTo: PayTo } | { error: string } {
  if (input.kind === 'upi') {
    const details = normalizeUpiId(input.details);
    return isValidUpiId(details)
      ? { payTo: { kind: 'upi', name: 'UPI', details } }
      : { error: 'That does not look like a UPI ID. It should read like name@bank.' };
  }
  const name = input.name.trim();
  const details = input.details.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n');
  if (name === '') return { error: 'Give it a name, like PayPal.' };
  if (details === '') return { error: 'Add the details someone needs to pay you.' };
  if (name.length > MAX_METHOD_NAME || details.length > MAX_METHOD_DETAILS) return { error: 'That is too long.' };
  return { payTo: { kind: 'other', name, details } };
}

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The stored document, trusting none of it: rules check only its outline, and this ends up in front of others. */
export function readPaymentPrefs(data: unknown): PaymentPrefs {
  if (!isMap(data)) return NO_PAYMENTS;
  const methods: PaymentMethod[] = [];
  for (const raw of Array.isArray(data['methods']) ? data['methods'].slice(0, MAX_PAYMENT_METHODS) : []) {
    if (!isMap(raw)) continue;
    const { id, kind, name, details } = raw;
    if (typeof id !== 'string' || id === '' || id === PAY_TO_NOTHING || methods.some((m) => m.id === id)) continue;
    if ((kind !== 'upi' && kind !== 'other') || typeof name !== 'string' || typeof details !== 'string') continue;
    const checked = checkPayTo({ kind, name, details });
    if ('payTo' in checked) methods.push({ id, ...checked.payTo });
  }
  const defaultId = methods.find((m) => m.id === data['defaultId'])?.id ?? methods[0]?.id ?? null;
  const groups = Object.fromEntries(
    Object.entries(isMap(data['groups']) ? data['groups'] : {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  return { methods, defaultId, groups };
}

/** UPI moves rupees only. */
export const worksIn = (method: PayTo, currency: string): boolean => method.kind !== 'upi' || currency === 'INR';

/** How they are paid in a group. A choice that no longer exists falls back to the default. */
export function payToIn(prefs: PaymentPrefs, groupId: string, currency: string): PayTo | null {
  const choice = prefs.groups[groupId];
  if (choice === PAY_TO_NOTHING) return null;
  const method = prefs.methods.find((m) => m.id === choice) ?? prefs.methods.find((m) => m.id === prefs.defaultId);
  if (!method || !worksIn(method, currency)) return null;
  return { kind: method.kind, name: method.name, details: method.details };
}

/** Each line of the details by itself, to copy one at a time: "IFSC: HDFC0001234" is labelled IFSC. */
export function detailLines(payTo: PayTo): { label: string; value: string }[] {
  return payTo.details.split('\n').map((line) => {
    const labelled = /^([^:]{1,30}):\s+(.+)$/.exec(line);
    return labelled ? { label: labelled[1]!.trim(), value: labelled[2]!.trim() } : { label: payTo.kind === 'upi' ? 'UPI ID' : payTo.name, value: line };
  });
}
