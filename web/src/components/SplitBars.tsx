import type { CSSProperties } from 'react';
import { usePersonStyle } from './people.js';
import { useMoney } from '../lib/money.js';

/** Everyone's part of one expense, each as a bar in their own colour, to one scale. */
export function SplitBars({
  splits,
  nameOf,
}: {
  splits: readonly { memberId: string; owedPaise: number }[];
  nameOf: (memberId: string) => string;
}) {
  const money = useMoney();
  const personStyle = usePersonStyle();
  const most = Math.max(1, ...splits.map((s) => s.owedPaise));
  return (
    <ul className="space-y-1">
      {splits.map((split, index) => {
        const style = personStyle(split.memberId, nameOf(split.memberId));
        return (
          <li key={split.memberId} className="flex min-h-8 items-center gap-3">
            <span className="relative h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-track">
              <span
                aria-hidden
                className="grow-x absolute inset-y-0 left-0"
                style={{ '--i': index, width: `${(split.owedPaise / most) * 62}%`, background: style.background } as CSSProperties}
              />
              <BarName name={nameOf(split.memberId)} fill={(split.owedPaise / most) * 62} color={style.color} />
            </span>
            <span className="tabular w-20 shrink-0 text-right text-base font-bold">{money(split.owedPaise)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A name over a bar that may be shorter than the name: written twice, once for
 * the filled part and once for the rest, so it reads on both.
 */
export function BarName({
  name, fill, color, className = 'px-2.5 text-sm',
}: {
  name: string;
  /** How much of the row is filled, in percent. */
  fill: number;
  color?: string;
  className?: string;
}) {
  const text = `absolute inset-0 flex items-center truncate font-semibold ${className}`;
  return (
    <>
      <span className={`${text} text-slate-900`} style={{ clipPath: `inset(0 0 0 ${fill}%)` }}>
        {name}
      </span>
      <span aria-hidden className={text} style={{ color, clipPath: `inset(0 ${100 - fill}% 0 0)` }}>
        {name}
      </span>
    </>
  );
}
