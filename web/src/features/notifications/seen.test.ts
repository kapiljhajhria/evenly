import { describe, expect, it } from 'vitest';
import { isSeenAt } from './seen.js';

describe('isSeenAt', () => {
  it('covers everything in the group being looked at', () => {
    expect(isSeenAt('/group/a/expense/e', '/group/a')).toBe(true);
    expect(isSeenAt('/group/a', '/group/a/settle')).toBe(true);
    expect(isSeenAt('/group/a/expense/e', '/group/ab')).toBe(false);
    expect(isSeenAt('/group/a/expense/e', '/')).toBe(false);
  });

  it('covers other pages only when it is that page', () => {
    expect(isSeenAt('/', '/')).toBe(true);
    expect(isSeenAt('/settings?x=1', '/settings')).toBe(true);
    expect(isSeenAt('/', '/group/a')).toBe(false);
  });
});
