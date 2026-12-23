import { describe, expect, it } from 'vitest';
import { checkPayTo, detailLines, NO_PAYMENTS, payToIn, readPaymentPrefs, type PaymentPrefs } from './payTo.js';

const upi = { id: 'u', kind: 'upi', name: 'UPI', details: 'kapil@oksbi' } as const;
const paypal = { id: 'p', kind: 'other', name: 'PayPal', details: 'kapil@example.com' } as const;
const prefs = (over: Partial<PaymentPrefs> = {}): PaymentPrefs => ({ methods: [upi, paypal], defaultId: 'u', groups: {}, ...over });

describe('checkPayTo', () => {
  it('tidies a UPI ID and names it', () => {
    expect(checkPayTo({ kind: 'upi', name: 'x', details: ' Kapil@OkSBI ' })).toEqual({ payTo: { kind: 'upi', name: 'UPI', details: 'kapil@oksbi' } });
  });

  it('keeps the case and lines of other details, without blank ones', () => {
    expect(checkPayTo({ kind: 'other', name: ' Bank ', details: ' Name: K J \r\n\n IFSC: HDFC0001234 ' })).toEqual({
      payTo: { kind: 'other', name: 'Bank', details: 'Name: K J\nIFSC: HDFC0001234' },
    });
  });

  it('refuses a wrong UPI ID, blanks and anything too long', () => {
    for (const bad of [
      { kind: 'upi', name: 'UPI', details: 'kapil' },
      { kind: 'other', name: ' ', details: 'x' },
      { kind: 'other', name: 'PayPal', details: ' \n ' },
      { kind: 'other', name: 'x'.repeat(31), details: 'x' },
      { kind: 'other', name: 'PayPal', details: 'x'.repeat(301) },
    ] as const) expect(checkPayTo(bad)).toHaveProperty('error');
  });
});

describe('readPaymentPrefs', () => {
  it('reads what it wrote', () => {
    expect(readPaymentPrefs(prefs({ groups: { g: 'p' } }))).toEqual(prefs({ groups: { g: 'p' } }));
  });

  it('drops anything malformed instead of failing', () => {
    expect(readPaymentPrefs(undefined)).toEqual(NO_PAYMENTS);
    expect(readPaymentPrefs({ methods: 'no', defaultId: 4, groups: [] })).toEqual(NO_PAYMENTS);
    expect(
      readPaymentPrefs({
        methods: [null, { ...upi, details: 'nope' }, { ...paypal, id: 'none' }, paypal, paypal, { ...upi, kind: 'link' }],
        defaultId: 'u',
        groups: { a: 'p', b: 7 },
      }),
    ).toEqual({ methods: [paypal], defaultId: 'p', groups: { a: 'p' } });
  });

  it('reads no more than ten', () => {
    const methods = Array.from({ length: 12 }, (_, i) => ({ ...paypal, id: `m${i}` }));
    expect(readPaymentPrefs({ methods, defaultId: 'm11' })).toMatchObject({ defaultId: 'm0', methods: { length: 10 } });
  });
});

describe('payToIn', () => {
  it('is the default, unless that group has its own choice', () => {
    const mine = prefs({ groups: { trip: 'p', secret: 'none', old: 'deleted' } });
    expect(payToIn(mine, 'any', 'INR')?.name).toBe('UPI');
    expect(payToIn(mine, 'trip', 'INR')).toEqual({ kind: 'other', name: 'PayPal', details: 'kapil@example.com' });
    expect(payToIn(mine, 'secret', 'INR')).toBeNull();
    expect(payToIn(mine, 'old', 'INR')?.name).toBe('UPI');
  });

  it('never offers UPI outside rupees, nor swaps in another unasked', () => {
    expect(payToIn(prefs(), 'g', 'EUR')).toBeNull();
    expect(payToIn(prefs({ groups: { g: 'p' } }), 'g', 'EUR')?.name).toBe('PayPal');
  });

  it('is nothing when there are none', () => {
    expect(payToIn(NO_PAYMENTS, 'g', 'INR')).toBeNull();
  });
});

describe('detailLines', () => {
  it('labels each line, and leaves links and emails whole', () => {
    expect(detailLines({ kind: 'other', name: 'Bank', details: 'IFSC: HDFC0001234\nhttps://paypal.me/k' })).toEqual([
      { label: 'IFSC', value: 'HDFC0001234' },
      { label: 'Bank', value: 'https://paypal.me/k' },
    ]);
    expect(detailLines(upi)).toEqual([{ label: 'UPI ID', value: 'kapil@oksbi' }]);
  });
});
