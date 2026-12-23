import { describe, expect, it } from 'vitest';
import { CallLimiter } from './callLimiter.js';

describe('CallLimiter', () => {
  it('refuses past the limit, until the minute is over', () => {
    const limiter = new CallLimiter();
    expect([1, 2, 3].map((ms) => limiter.allow('a', 2, ms))).toEqual([true, true, false]);
    expect(limiter.allow('a', 2, 60_000)).toBe(false);
    expect(limiter.allow('a', 2, 60_001)).toBe(true);
  });

  it('counts each person separately', () => {
    const limiter = new CallLimiter();
    expect(limiter.allow('a', 1, 0)).toBe(true);
    expect(limiter.allow('a', 1, 1)).toBe(false);
    expect(limiter.allow('b', 1, 1)).toBe(true);
  });
});
