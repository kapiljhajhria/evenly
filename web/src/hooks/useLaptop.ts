import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(min-width: 64rem)');
const subscribe = (onChange: () => void) => {
  const q = query();
  q.addEventListener('change', onChange);
  return () => q.removeEventListener('change', onChange);
};

/** Room for two columns: the same width as Tailwind's `lg`. For what CSS alone cannot decide. */
export const useLaptop = (): boolean => useSyncExternalStore(subscribe, () => query().matches);
