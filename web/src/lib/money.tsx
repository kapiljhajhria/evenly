import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_CURRENCY, moneyIn, setMoneyLocale, type Money } from '@app/shared';

// Everyone sees amounts the way they write numbers: €12.50 or 12,50 €.
setMoneyLocale(navigator.language);

const CurrencyContext = createContext(DEFAULT_CURRENCY);

/** Everything inside is in this currency. */
export function CurrencyProvider({ currency, children }: { currency: string; children: ReactNode }) {
  return <CurrencyContext value={currency}>{children}</CurrencyContext>;
}

/** How to write and read amounts here: in the open group's currency. */
export const useMoney = (): Money => moneyIn(useContext(CurrencyContext));
