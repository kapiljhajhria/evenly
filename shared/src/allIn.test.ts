import { describe, expect, it } from 'vitest';
import { allInSummary } from './allIn.js';

const joined = (ticks: number, of: number) => Array.from({ length: of }, (_, i) => ({ uid: `u${i}`, allInAt: i < ticks ? {} : null }));

describe('allInSummary', () => {
  it.each([[1, 2, true], [1, 3, false], [2, 3, true], [2, 5, false], [3, 5, true], [0, 1, false], [0, 0, false]])(
    '%i of %i ticked: ready is %s',
    (ticks, of, ready) => expect(allInSummary(joined(ticks, of)).ready).toBe(ready),
  );

  it('counts only people who have joined', () => {
    const summary = allInSummary([...joined(1, 2), { uid: null, allInAt: {} }, { uid: null }]);
    expect(summary).toMatchObject({ needed: 1, ready: true, everyone: false });
    expect(summary.confirmed).toHaveLength(1);
    expect(summary.joined).toHaveLength(2);
  });
});
