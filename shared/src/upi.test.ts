import { describe, expect, it } from 'vitest';
import { isValidUpiId, normalizeUpiId } from './upi.js';

describe('UPI ids', () => {
  it('accepts the usual shapes', () => {
    for (const id of ['kapil@upi', 'kapil.j-1@oksbi', '9876543210@ybl', 'a_b@icici']) expect(isValidUpiId(id)).toBe(true);
  });

  it('rejects things that are not a VPA', () => {
    for (const id of ['kapil', '@upi', 'a@1', 'kapil@', 'kapil @upi', '', 42, null, 'x'.repeat(60) + '@upi']) {
      expect(isValidUpiId(id)).toBe(false);
    }
  });

  it('normalizes case and blanks', () => {
    expect(normalizeUpiId('  Kapil@OkSBI ')).toBe('kapil@oksbi');
    expect(normalizeUpiId('   ')).toBeNull();
  });
});
