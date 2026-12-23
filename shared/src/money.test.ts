import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCIES, currencyDigits, currencyOfCountry, groupCurrency } from './currency.js';
import { basisPointsToPercentString, moneyIn, parsePercentToBasisPoints, setMoneyLocale } from './money.js';

afterEach(() => setMoneyLocale('en'));
/** Intl puts no-break spaces around symbols. */
const plainSpaces = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('rupees, whoever is looking', () => {
  it.each(['en', 'en-IN', 'en-US', 'de-DE', 'not a locale!'])('in %s', (locale) => {
    setMoneyLocale(locale);
    const money = moneyIn('INR');
    expect(money.full(12345650)).toBe('₹1,23,456.50');
    expect(money(3685000)).toBe('₹36,850');
    expect(money.full(-550)).toBe('-₹5.50');
    expect(money.input(3334)).toBe('33.34');
    expect(money.symbolAfter).toBe(false);
  });

  it.each([
    ['33.34', 3334], ['33.4', 3340], ['33', 3300], ['0.05', 5], ['.5', 50], ['1,234.50', 123450], ['₹12', 1200], ['-5.5', -550],
    ['1,23,456', 12345600], ['1,500', 150000], ['12.', 1200], ['12,50', 1250], ['१२.५', 1250],
  ])('parses %s', (input, expected) => expect(moneyIn('INR').parse(input)).toBe(expected));

  it.each(['', '.', 'abc', '1.234', '1.2.3', '--1', '1.2,3.4'])('rejects %s', (input) =>
    expect(moneyIn('INR').parse(input)).toBeNull());
});

describe('where the symbol goes', () => {
  it.each([
    ['en-IE', 'EUR', 123450, '€1,234.50', false],
    ['de-DE', 'EUR', 123450, '1.234,50 €', true],
    ['fr-FR', 'EUR', 123450, '1 234,50 €', true],
    ['nl-NL', 'EUR', 123450, '€ 1.234,50', false],
    ['en-US', 'USD', 123450, '$1,234.50', false],
    ['sv-SE', 'SEK', 123450, '1 234,50 kr', true],
    ['pl-PL', 'PLN', 1234550, '12 345,50 zł', true],
    ['en-IN', 'USD', 12345650, '$1,23,456.50', false],
    ['ja-JP', 'JPY', 1234, '¥1,234', false],
    ['en', 'KWD', 1234567, 'KWD 1,234.567', false],
  ])('%s writes %s %i as %s', (locale, currency, amount, text, after) => {
    setMoneyLocale(locale);
    const money = moneyIn(currency);
    expect(plainSpaces(money.full(amount)).replace('￥', '¥')).toBe(text);
    expect(money.symbolAfter).toBe(after);
  });

  it('keeps digits people can type back, in Arabic too', () => {
    setMoneyLocale('ar-EG');
    expect(moneyIn('EGP').full(1250)).toMatch(/12[.,٫]50/);
  });
});

describe('typing', () => {
  it.each([
    ['de-DE', 'EUR', '12,50', 1250],
    ['de-DE', 'EUR', '12.50', 1250],
    ['de-DE', 'EUR', '1.500', 150000],
    ['de-DE', 'EUR', '1.234,50 €', 123450],
    ['de-DE', 'EUR', '1,234.50', 123450],
    ['de-DE', 'EUR', '12,505', null],
    ['fr-FR', 'EUR', '1 234,5', 123450],
    ['de-CH', 'CHF', "1'234.50", 123450],
    ['en-US', 'USD', '1.234,50', 123450],
    ['en-US', 'JPY', '1,234', 1234],
    ['en-US', 'JPY', '12.5', null],
    ['en-US', 'KWD', '1.234', 1234],
    ['de-DE', 'KWD', '1,234', 1234],
    ['ar-EG', 'EGP', '١٢٫٥٠', 1250],
  ])('%s %s "%s" is %s', (locale, currency, raw, expected) => {
    setMoneyLocale(locale);
    expect(moneyIn(currency).parse(raw)).toBe(expected);
  });

  it('reads back exactly what it shows, for every currency and habit', () => {
    for (const locale of ['en-US', 'en-IN', 'de-DE', 'fr-FR', 'de-CH', 'pt-BR', 'ar-EG', 'hi-IN', 'sv-SE', 'fa-IR']) {
      setMoneyLocale(locale);
      for (const currency of CURRENCIES) {
        const money = moneyIn(currency);
        for (const amount of [1, 50, 1234, 100000, 123456789]) {
          expect(money.parse(money.input(amount)), `${locale} ${currency} ${money.input(amount)}`).toBe(amount);
          expect(money.parse(money.full(amount)), `${locale} ${currency} ${money.full(amount)}`).toBe(amount);
          expect(money.parse(money(amount)), `${locale} ${currency} ${money(amount)}`).toBe(amount);
        }
      }
    }
  });
});

it('plain is the same everywhere', () => {
  setMoneyLocale('de-DE');
  expect([moneyIn('EUR').plain(-550), moneyIn('EUR').plain(5), moneyIn('JPY').plain(12), moneyIn('KWD').plain(1)]).toEqual([
    '-5.50', '0.05', '12', '0.001',
  ]);
  expect(plainSpaces(moneyIn('EUR').about(1249))).toBe('12 €');
});

describe('currencies', () => {
  it('knows them by country', () => {
    expect(['IN', 'de', 'US', 'JP', 'GB', 'AE', 'CH', 'ZZ', null].map((c) => currencyOfCountry(c))).toEqual([
      'INR', 'EUR', 'USD', 'JPY', 'GBP', 'AED', 'CHF', null, null,
    ]);
    expect(CURRENCIES.every((c) => /^[A-Z]{3}$/.test(c))).toBe(true);
  });

  it('falls back to rupees', () => {
    expect([{}, { currency: 5 }, { currency: 'rupees' }, null, { currency: 'EUR' }].map(groupCurrency)).toEqual([
      'INR', 'INR', 'INR', 'INR', 'EUR',
    ]);
    expect([currencyDigits('INR'), currencyDigits('JPY'), currencyDigits('KWD')]).toEqual([2, 0, 3]);
  });
});

describe('percents', () => {
  it.each([['25.5', 2550], ['25,5', 2550], ['100', 10000], ['0.01', 1]])('%s%% -> %i bp', (input, expected) =>
    expect(parsePercentToBasisPoints(input)).toBe(expected));
  it('trims zeros', () => expect([2550, 10000, 3333].map(basisPointsToPercentString)).toEqual(['25.5', '100', '33.33']));
});
