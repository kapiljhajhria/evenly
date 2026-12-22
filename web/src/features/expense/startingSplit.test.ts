import { describe, expect, it } from 'vitest';
import { defaultSplitFrom, defaultSplitValue, startingSplit } from './startingSplit.js';

const usual = { type: 'portions' as const, entries: [{ memberId: 'a', portions: 2 }, { memberId: 'b', portions: 1 }, { memberId: 'c', portions: 0 }] };
const last = { splitType: 'equal' as const, inputs: { a: 1 }, excluded: ['b', 'c'] };

describe('defaultSplitValue', () => {
  it('leaves out whoever was left out', () => {
    expect(defaultSplitValue(usual, ['a', 'b', 'c'])).toEqual({ a: 2, b: 1 });
  });
  it('puts in someone who joined later, and forgets someone removed', () => {
    expect(defaultSplitValue(usual, ['a', 'c', 'new'])).toEqual({ a: 2, new: 1 });
  });
  it('is nothing when there is no usable default', () => {
    expect(defaultSplitValue(null, ['a'])).toBeNull();
    expect(defaultSplitValue({ type: 'portions', entries: [] }, ['a'])).toBeNull();
    expect(defaultSplitValue(usual, ['c'])).toBeNull();
  });
});

describe('defaultSplitFrom', () => {
  it('survives a round trip', () => {
    expect(defaultSplitFrom({ a: 2, b: 1 }, ['a', 'b', 'c'])).toEqual(usual);
  });
  it('stores nothing for everyone, equally', () => {
    expect(defaultSplitFrom({ a: 1, b: 1 }, ['a', 'b'])).toBeNull();
  });
});

describe('startingSplit', () => {
  const memberIds = ['a', 'b', 'c'];
  it('starts from the group default first, then your last split, then equally', () => {
    expect(startingSplit({ defaults: usual, last, memberIds })).toEqual({ splitType: 'portions', splitValue: { a: 2, b: 1 } });
    expect(startingSplit({ defaults: null, last, memberIds })).toEqual({ splitType: 'equal', splitValue: { a: 1 } });
    expect(startingSplit({ defaults: null, last: null, memberIds })).toBeNull();
  });
});
