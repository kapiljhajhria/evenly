import { formatDate, localDateString, type DateFormat } from '@app/shared';
import type { TabWithId } from './api.js';

/** "12 Dec – 19 Dec", or "From 12 Dec" while open. Tabs settled before end dates existed end the day they settled. */
export function tabDates(tab: TabWithId, format: DateFormat): string {
  const start = formatDate(tab.startDate, format);
  const end = tab.endDate ?? (tab.status === 'settled' && tab.settledAt ? localDateString(tab.settledAt.toDate()) : null);
  return end ? `${start} – ${formatDate(end, format)}` : `From ${start}`;
}
