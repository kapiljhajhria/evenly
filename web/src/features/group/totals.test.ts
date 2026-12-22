import { describe, expect, it } from 'vitest';
import { memberSides } from './totals.js';

const expense = (paidBy: string, amountPaise: number, splits: Record<string, number>, extra = {}) => ({
  type: 'expense' as const,
  paidBy,
  amountPaise,
  splits: Object.entries(splits).map(([memberId, owedPaise]) => ({ memberId, owedPaise })),
  ...extra,
});
const payment = (from: string, to: string, amountPaise: number) => ({
  ...expense(from, amountPaise, { [to]: amountPaise }),
  type: 'settlement' as const,
});

describe('memberSides', () => {
  const entries = [
    expense('a', 900, { a: 300, b: 300, c: 300 }),
    expense('b', 600, { a: 200, b: 200, c: 200 }),
    payment('c', 'a', 100),
    payment('a', 'b', 50),
  ];

  it('splits a balance into paid, share, sent and received', () => {
    expect(memberSides(entries, 'a', 350)).toEqual({ paidPaise: 900, sharePaise: 500, sentPaise: 50, receivedPaise: 100 });
    expect(memberSides(entries, 'c', -400)).toEqual({ paidPaise: 0, sharePaise: 500, sentPaise: 100, receivedPaise: 0 });
  });

  it('gives nothing when the entries do not add up to the stored balance', () => {
    expect(memberSides(entries.slice(1), 'a', 350)).toBeNull();
  });

  it('leaves out deleted entries and personal expenses', () => {
    const more = [...entries, expense('a', 5000, { a: 5000 }), expense('b', 900, { a: 900 }, { deletedAt: {} })];
    expect(memberSides(more, 'a', 350)?.paidPaise).toBe(900);
  });
});
