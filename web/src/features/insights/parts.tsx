import type { CategorySpend } from '@app/shared';
import { sharePercent, UNCATEGORIZED } from '@app/shared';
import { Card, Heading,
} from '../../components/ui.js';
import { useMoney } from '../../lib/money.js';

/** What a group's insights and your own stats both draw with. */

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="tabular text-xl font-bold">{value}</dd>
    </div>
  );
}

// ------------------------------------------------------------- categories

export function CategoryBreakdown({
  categories,
  selected,
  onSelect,
  title,
}: {
  categories: CategorySpend[];
  selected: string | null;
  onSelect: (key: string) => void;
  title: string;
}) {
  const money = useMoney();
  const total = categories.reduce((sum, c) => sum + c.paise, 0);
  const max = Math.max(1, ...categories.map((c) => c.paise));
  const untagged = categories.find((c) => c.key === UNCATEGORIZED);

  return (
    <Card className="space-y-4">
      <SectionTitle title={title} hint="Tap a category to see only that." />
      {categories.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing in this view.</p>
      ) : (
        <ul className="space-y-1">
          {categories.map((c, index) => {
            const on = selected === c.key;
            const dim = selected !== null && !on;
            const share = sharePercent(c.paise, total);
            return (
              <li key={c.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(c.key)}
                  className={`w-full rounded-xl py-2 text-left transition ${on ? 'bg-track px-2' : ''} ${dim ? 'opacity-55' : ''}`}
                >
                  <span className="flex items-baseline gap-2 text-base">
                    <span aria-hidden className="w-6 text-center text-lg leading-none">{c.emoji}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.label}</span>
                    <span className="tabular text-sm text-slate-500">{share}</span>
                    <span className="tabular min-w-20 text-right text-lg font-bold">{money(c.paise)}</span>
                  </span>
                  <Bar
                    fraction={c.paise / max}
                    color={c.key === UNCATEGORIZED ? 'var(--color-slate-400)' : `var(--person-${index % 9})`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {untagged && untagged.count > 0 && (
        <p className="text-sm text-pretty text-slate-500">
          {untagged.emoji} {untagged.count === 1 ? '1 expense has' : `${untagged.count} expenses have`} no category.
          Open {untagged.count === 1 ? 'it' : 'one'} and pick a category to sharpen this picture.
        </p>
      )}
    </Card>
  );
}

/** The bar under a row; the row's text carries the exact value. */
export function Bar({ fraction, color }: { fraction: number; color: string }) {
  return (
    <span aria-hidden className="mt-1.5 block h-3.5 rounded-[5px] bg-track">
      <span
        className="block h-full rounded-[5px] transition-[width]"
        style={{ width: `${Math.max(fraction * 100, fraction > 0 ? 2 : 0)}%`, background: color }}
      />
    </span>
  );
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <Heading>{title}</Heading>
      {hint && <p className="text-sm text-pretty text-slate-500">{hint}</p>}
    </div>
  );
}
