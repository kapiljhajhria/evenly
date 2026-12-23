import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { categoryInfo, formatDate, formatTime, itemQty, pricedTotal, tabItems, type TabBill, type TabItem } from '@app/shared';
import { useDisplayDateFormat } from '../../stores/preferences.js';
import { Heading, Switch } from '../../components/ui.js';
import type { TabWithId } from './api.js';
import { useMoney } from '../../lib/money.js';

/**
 * A tick says "this line matches the paper". It is tied to what the line says
 * — name, quantity and price — so fixing a line clears its tick and asks for
 * a fresh look. Kept on this device only: checking slips is one person's job
 * at one sitting, and nothing else reads it.
 */
const itemKey = (bill: TabBill, index: number, item: TabItem) =>
  `${bill.id}|${index}|${item.name}|${itemQty(item)}|${item.pricePaise ?? ''}`;

const storageKey = (tabId: string) => `evenly:tab-recheck:${tabId}`;

function load(tabId: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey(tabId));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function useChecks(tabId: string) {
  const [checks, setChecks] = useState(() => load(tabId));
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(tabId), JSON.stringify([...checks]));
    } catch {
      // Storage full or blocked: ticks still work for this visit.
    }
  }, [tabId, checks]);
  const set = useCallback((keys: string[], on: boolean) => {
    setChecks((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);
  return { checks, set, clear: () => setChecks(new Set()) };
}

/**
 * Go through the paper slips one by one and tick what matches. Checked bills
 * drop out of the list, so what is left is exactly what still needs a look;
 * a line that is wrong gets fixed in place.
 */
export function RecheckView({
  tab, open, editingId, editor, onEdit, addMissed,
}: {
  tab: TabWithId;
  open: boolean;
  editingId: string | null;
  /** The form for the bill being fixed, shown in its place. */
  editor: ReactNode;
  onEdit: (billId: string) => void;
  /** The form for a slip that was never logged. */
  addMissed: ReactNode;
}) {
  const money = useMoney();
  const dateFormat = useDisplayDateFormat();
  const { checks, set, clear } = useChecks(tab.id);
  const [showChecked, setShowChecked] = useState(false);

  const keysOf = (bill: TabBill) => bill.items.map((item, i) => itemKey(bill, i, item));
  const isDone = (bill: TabBill) => keysOf(bill).every((key) => checks.has(key));
  const doneBills = tab.bills.filter(isDone).length;
  const allKeys = tab.bills.flatMap(keysOf);
  const doneItems = allKeys.filter((key) => checks.has(key)).length;
  const total = pricedTotal(tabItems(tab.bills).map((e) => e.item));
  // Oldest first, like a stack of slips; the bill being fixed stays on screen even once ticked.
  const shown = tab.bills.filter((bill) => showChecked || !isDone(bill) || bill.id === editingId);

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        <Heading aside={`${doneBills} of ${tab.bills.length} bills · ${doneItems} of ${allKeys.length} items`}>Recheck</Heading>
        <div className="h-4 overflow-hidden rounded-[5px] bg-track" aria-hidden>
          <div
            className="h-full rounded-[5px] bg-emerald-600 transition-[width]"
            style={{ width: `${allKeys.length ? (doneItems / allKeys.length) * 100 : 0}%` }}
          />
        </div>
        <p className="text-sm text-pretty text-slate-500">
          Take each slip, find it below and tick every line that matches: name, quantity and amount. If a line is
          wrong, tap Fix. A slip you can’t find here was never logged; add it.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <label className="flex min-h-11 items-center gap-3 text-base">
            <Switch checked={showChecked} onChange={setShowChecked} label="Show checked bills" />
            Show checked bills
          </label>
          {doneItems > 0 && (
            <button
              type="button"
              onClick={() => window.confirm('Clear every tick and start the recheck over?') && clear()}
              className="min-h-11 text-base font-semibold text-slate-600 underline underline-offset-4"
            >
              Start over
            </button>
          )}
        </div>
      </div>

      {open && addMissed}

      {doneBills === tab.bills.length && tab.bills.length > 0 && (
        <p className="rounded-xl bg-emerald-50 px-3.5 py-3 text-sm text-pretty text-emerald-800">
          Every bill matches its slip. Together they come to{' '}
          <span className="tabular font-medium">{money(total)}</span> before tax — if the hotel’s final
          statement shows more before tax, a slip is still missing here.
        </p>
      )}

      <ul className="space-y-2">
        {shown.map((bill) => {
          if (bill.id === editingId) return <li key={bill.id}>{editor}</li>;
          const keys = keysOf(bill);
          const done = keys.filter((key) => checks.has(key)).length;
          const state = done === keys.length ? 'done' : done > 0 ? 'partial' : 'todo';
          return (
            <li
              key={bill.id}
              className={`rounded-xl bg-white p-3 ring-1 ring-inset ${
                state === 'done' ? 'ring-emerald-600' : state === 'partial' ? 'ring-slate-500' : 'ring-slate-200'
              }`}
            >
              <div className="flex items-baseline gap-2">
                <p className="min-w-0 flex-1 text-base">
                  <span className="font-bold">{formatDate(bill.date, dateFormat)}</span>
                  {bill.time && <span className="text-slate-500"> · {formatTime(bill.time)}</span>}
                  {bill.label && <span className="text-slate-500"> · {bill.label}</span>}
                </p>
                <span className="tabular text-lg font-bold">{money(pricedTotal(bill.items))}</span>
              </div>
              <ul className="mt-1">
                {bill.items.map((item, i) => {
                  const key = keys[i]!;
                  const checked = checks.has(key);
                  const qty = itemQty(item);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => set([key], !checked)}
                        className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left text-base hover:bg-slate-50"
                      >
                        <Tick on={checked} />
                        <span className={`min-w-0 flex-1 ${checked ? 'text-slate-500' : 'text-slate-900'}`}>
                          {qty > 1 && <span className="tabular font-medium">{qty}× </span>}
                          {item.name}{' '}
                          <span className="text-sm text-slate-500">{categoryInfo(item.category).label}</span>
                        </span>
                        <span className={`tabular shrink-0 text-right ${checked ? 'text-slate-500' : 'font-semibold'}`}>
                          {item.pricePaise === null ? (
                            <span className="text-sm text-amber-700">no price</span>
                          ) : qty > 1 ? (
                            <>
                              <span className="text-sm font-normal text-slate-500">
                                {qty} × {money(Math.round(item.pricePaise / qty))} ={' '}
                              </span>
                              {money(item.pricePaise)}
                            </>
                          ) : (
                            money(item.pricePaise)
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => set(keys, state !== 'done')}
                  className="min-h-12 flex-1 rounded-btn bg-btn2 px-3 text-base font-bold text-on-btn2 ring-1 ring-slate-200 ring-inset hover:ring-slate-400"
                >
                  {state === 'done' ? 'Untick bill' : 'Whole bill matches'}
                </button>
                {open && (
                  <button
                    type="button"
                    onClick={() => onEdit(bill.id)}
                    className="min-h-12 rounded-btn px-5 text-base font-bold ring-1 ring-slate-300 ring-inset hover:ring-slate-500"
                  >
                    Fix
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid size-6 shrink-0 place-items-center rounded-md ring-1 ${
        on ? 'bg-emerald-600 text-on-tone ring-emerald-600' : 'bg-white ring-slate-500'
      }`}
    >
      {on && (
        <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}
