import { currencyDigits, DEFAULT_CURRENCY } from './currency.js';
import type { Paise } from './types.js';

/** 10000 basis points = 100%. */
export const BASIS_POINTS_TOTAL = 10000;

export class MoneyError extends Error {
  override name = 'MoneyError';
}

export function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n);
}

export function assertPaise(n: unknown, label = 'amount'): asserts n is Paise {
  if (!isInt(n)) throw new MoneyError(`${label} must be an integer number of paise, got ${String(n)}`);
}

/**
 * How one currency is written and typed. Calling it gives the everyday form,
 * without a bare ".00": `money(3685000)` is "₹36,850". Amounts are whole
 * numbers of the currency's smallest unit — called paise all over this code,
 * whatever the currency: cents, or yen, which have nothing smaller.
 */
export interface Money {
  (paise: Paise): string;
  currency: string;
  /** Digits after the point: 2 for rupees, 0 for yen, 3 for Kuwaiti dinars. */
  digits: number;
  /** With every decimal: "₹36,850.00". */
  full: (paise: Paise) => string;
  /** To the nearest whole rupee, euro, yen: for averages. */
  about: (paise: number) => string;
  /** "36850.00": for spreadsheets and other apps, the same everywhere. */
  plain: (paise: Paise) => string;
  /** What an amount box holds: like plain, with this person's decimal mark. */
  input: (paise: Paise) => string;
  /** Typed text to an amount; null when it isn't one. */
  parse: (raw: string) => Paise | null;
  symbol: string;
  /** Whether the symbol goes after the number here: 12,50 €. */
  symbolAfter: boolean;
}

let viewerLocale = 'en';
const cache = new Map<string, Money>();

/** Whose way of writing numbers to use. The app sets the browser's; the server keeps English. */
export function setMoneyLocale(locale: string): void {
  try {
    viewerLocale = Intl.getCanonicalLocales(locale)[0] ?? 'en';
  } catch {
    viewerLocale = 'en';
  }
  cache.clear();
}

export function moneyIn(currency: string): Money {
  const cached = cache.get(currency);
  if (cached) return cached;
  const money = build(currency, currency === DEFAULT_CURRENCY ? 'en-IN' : viewerLocale);
  cache.set(currency, money);
  return money;
}

function build(currency: string, locale: string): Money {
  const digits = currencyDigits(currency);
  const unit = 10 ** digits;
  const style = (fraction: number) =>
    // Latin digits everywhere: they sit next to English words, and can be typed back.
    new Intl.NumberFormat(locale, {
      style: 'currency', currency, numberingSystem: 'latn',
      minimumFractionDigits: fraction, maximumFractionDigits: fraction,
    });
  const exact = style(digits);
  const whole = style(0);
  const signed = (paise: Paise, format: Intl.NumberFormat) =>
    `${paise < 0 ? '-' : ''}${format.format(Math.abs(paise) / unit)}`;

  const full = (paise: Paise): string => {
    assertPaise(paise);
    return signed(paise, exact);
  };
  const short = (paise: Paise): string => {
    assertPaise(paise);
    return signed(paise, paise % unit === 0 ? whole : exact);
  };
  const plain = (paise: Paise): string => {
    assertPaise(paise);
    return decimalString(paise, digits);
  };

  const parts = exact.formatToParts(1);
  const at = parts.findIndex((part) => part.type === 'currency');
  const symbol = parts[at]?.value ?? currency;
  const comma = new Intl.NumberFormat(locale, { numberingSystem: 'latn' })
    .formatToParts(1.5)
    .some((part) => part.type === 'decimal' && part.value === ',');

  return Object.assign((paise: Paise) => short(paise), {
    currency,
    digits,
    full,
    about: (paise: number) => short(Math.round(paise / unit) * unit),
    plain,
    input: (paise: Paise) => (comma ? plain(paise).replace('.', ',') : plain(paise)),
    parse: (raw: string) => parseAmount(raw, digits, comma ? ',' : '.', [symbol, currency]),
    symbol,
    symbolAfter: at > parts.findIndex((part) => part.type === 'integer'),
  });
}

/** `3334` -> `"33.34"`. */
function decimalString(units: number, digits: number): string {
  const text = String(Math.abs(units)).padStart(digits + 1, '0');
  const sign = units < 0 ? '-' : '';
  return digits === 0 ? `${sign}${text}` : `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/** Arabic, Persian and Devanagari keyboards type their own digits. */
const latinDigits = (text: string): string =>
  text
    .replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f]/g, (d) => String((d.charCodeAt(0) - (d >= '\u0966' ? 0x966 : d >= '\u06f0' ? 0x6f0 : 0x660)) % 10))
    .replaceAll('\u066b', '.')
    .replaceAll('\u066c', '');

/**
 * Reads "1,234.50" and "1.234,50" alike. `point` is this person's decimal
 * mark; the other one normally separates thousands, but a keyboard may only
 * offer that one, so "12,50" still means twelve and a half. "1.500" follows
 * the person's own habit.
 */
function parseAmount(raw: string, digits: number, point: '.' | ',', symbols: string[]): Paise | null {
  let text = latinDigits(raw);
  for (const symbol of symbols) text = text.replaceAll(symbol, '');
  text = text.replace(/[\s'’₹\u200e\u200f\u061c]/g, '');
  const negative = text.startsWith('-');
  if (negative) text = text.slice(1);
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return null;

  const other = point === '.' ? ',' : '.';
  const others = text.split(other).length - 1;
  if (others === 1 && text.lastIndexOf(other) > text.lastIndexOf(point)) {
    const after = text.length - text.indexOf(other) - 1;
    const swapped = text.includes(point);
    if (after > 0 && after <= digits && (swapped || after < 3)) {
      if (swapped && !new RegExp(`^\\d{1,3}(\\${point}\\d{2,3})*\\${other}`).test(text)) return null;
      text = text.replaceAll(point, '').replace(other, point);
    } else if (swapped) return null;
  }
  const [wholePart = '', fraction = '', ...rest] = text.replaceAll(other, '').split(point);
  if (rest.length > 0 || fraction.length > digits) return null;
  const units = Number(wholePart || '0') * 10 ** digits + Number(fraction.padEnd(digits, '0') || '0');
  if (!Number.isSafeInteger(units)) return null;
  return negative && units !== 0 ? -units : units;
}

/** `"25.5"` -> `2550` basis points. */
export function parsePercentToBasisPoints(raw: string): BasisPointsResult {
  const cleaned = raw.replace(/[%\s]/g, '').replace(',', '.');
  if (cleaned === '' || !/^\d*(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole = '', frac = ''] = cleaned.split('.');
  if (whole === '' && frac === '') return null;
  return Number(whole || '0') * 100 + Number(frac.padEnd(2, '0') || '0');
}
type BasisPointsResult = number | null;

/** `2550` -> `"25.5"` (trailing zeros trimmed). */
export function basisPointsToPercentString(bp: number): string {
  return decimalString(bp, 2).replace(/\.?0+$/, '');
}
