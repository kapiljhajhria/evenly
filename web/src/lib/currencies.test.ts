import { describe, expect, it } from 'vitest';
import { currencyLabel, guessCurrency } from './currencies.js';

describe('guessCurrency', () => {
  it.each([
    ['Asia/Kolkata', ['en-US'], 'INR'],
    ['Asia/Calcutta', ['en-US'], 'INR'],
    ['Europe/Berlin', ['de'], 'EUR'],
    ['Asia/Tokyo', [], 'JPY'],
    ['America/New_York', ['es-MX'], 'USD'],
  ])('%s is where the device is, whatever its language', (zone, languages, currency) =>
    expect(guessCurrency(zone, languages)).toBe(currency),
  );

  it('goes by the language’s region when the time zone names no country', () => {
    expect(guessCurrency('UTC', ['en', 'en-GB'])).toBe('GBP');
  });

  it('is rupees when nothing says otherwise', () => {
    expect(guessCurrency('UTC', ['en'])).toBe('INR');
    expect(guessCurrency('UTC', ['not a language'])).toBe('INR');
    expect(guessCurrency('UTC', [])).toBe('INR');
  });
});

describe('currencyLabel', () => {
  it('adds the sign where there is one', () => {
    expect(currencyLabel('EUR')).toBe('EUR €');
    expect(currencyLabel('CHF')).toBe('CHF');
  });
});
