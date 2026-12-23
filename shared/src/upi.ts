/**
 * UPI IDs (VPAs). The app never moves money itself: whoever owes copies the ID
 * into their own UPI app, and records the payment afterwards.
 */
export const MAX_UPI_ID = 60;

/** `name@bank`: the handle may have dots, dashes and underscores; the bank part is letters (and digits after the first). */
const UPI_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,}@[a-zA-Z][a-zA-Z0-9]{1,}$/;

export function isValidUpiId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_UPI_ID && UPI_ID.test(value);
}

/** Trimmed and lower-cased; null for blank, so clearing the field removes it. */
export function normalizeUpiId(input: string): string | null {
  const value = input.trim().toLowerCase();
  return value === '' ? null : value;
}
