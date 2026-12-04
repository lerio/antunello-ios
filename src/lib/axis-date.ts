import type { TimeRange } from '@/lib/query-keys';

/**
 * X-axis labels, at a granularity that suits the range.
 *
 * A range of years labelled by day would print every point identically, and a
 * range of days labelled by year would do the same.
 */
export function formatAxisDate(isoDate: string | undefined, timeRange: TimeRange): string {
  if (!isoDate) return '';

  const date = new Date(`${isoDate}T00:00:00.000Z`);

  if (timeRange === '1m') {
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }
  if (timeRange === '1y') {
    return date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  }
  return date.toLocaleDateString('en-GB', { year: 'numeric', timeZone: 'UTC' });
}
