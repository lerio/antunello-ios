/**
 * The balance chart's series.
 *
 * The database returns each bucket's change; anchoring walks backwards from
 * today's total so the chart's last point *is* the total printed above it,
 * rather than a figure that happens to be near it. Walking forwards from an
 * opening balance would accumulate every rounding and conversion error, and the
 * two figures would drift apart.
 */

import type { TimeRange } from '@/lib/query-keys';

export type AnchoredDataPoint = {
  /** `YYYY-MM-DD`, the bucket's start. */
  date: string;
  balance: number;
};

/**
 * How far back each range reaches, or null for "everything".
 *
 * @param timeRange The selected range.
 * @returns A `YYYY-MM-DD` start date, or null.
 */
export function getStartDateForTimeRange(timeRange: TimeRange): string | null {
  const daysAgo =
    timeRange === '1m' ? 30
    : timeRange === '1y' ? 365
    : timeRange === '5y' ? 5 * 365
    : null;

  if (daysAgo === null) return null;

  const start = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return start.toISOString().split('T')[0];
}

/**
 * Anchors per-bucket deltas to the current total.
 *
 * @param buckets Buckets ordered oldest first, each with its change.
 * @param anchor The current total.
 * @returns One point per bucket, oldest first.
 */
export function anchorDeltas(
  buckets: readonly { date: string; delta: number }[],
  anchor: number,
): AnchoredDataPoint[] {
  const points: AnchoredDataPoint[] = [];
  let running = anchor;

  for (let index = buckets.length - 1; index >= 0; index -= 1) {
    points[index] = { date: buckets[index].date, balance: running };
    running -= buckets[index].delta;
  }

  return points;
}

/**
 * The day after the same calendar day `monthsBack` months before `today`,
 * clamped to the target month's last day (31 Mar → 28 Feb).
 *
 * The net worth change since that day is the sum of every daily delta *after*
 * it, so this is the first date to ask the series RPC for.
 *
 * @param today `YYYY-MM-DD` in the user's time zone.
 * @param monthsBack 1 for last month, 12 for last year.
 * @returns A `YYYY-MM-DD` date.
 */
export function dayAfterSameDayEarlier(today: string, monthsBack: number): string {
  const [year, month, day] = today.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 - monthsBack, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay) + 1);
  return target.toISOString().split('T')[0];
}

/**
 * The same calendar day `monthsBack` months before `today`, clamped like
 * `dayAfterSameDayEarlier`.
 */
export function sameDayEarlier(today: string, monthsBack: number): string {
  const next = new Date(`${dayAfterSameDayEarlier(today, monthsBack)}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() - 1);
  return next.toISOString().split('T')[0];
}

/**
 * Moves the point covering `date` onto that exact day and balance.
 *
 * A weekly point carries its week's closing balance, so a marker for a single
 * day would otherwise sit off the curve. A `date` up to a week before the first
 * point takes the first point, since the series can start just after it.
 *
 * @returns The new series and the moved point's index, or -1 if none covers it.
 */
export function pinPoint(
  points: readonly AnchoredDataPoint[],
  date: string,
  balance: number,
): { points: AnchoredDataPoint[]; index: number } {
  let index = points.findLastIndex((point) => point.date <= date);
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  if (index < 0 && points.length > 0 && Date.parse(points[0].date) - Date.parse(date) <= weekMs) {
    index = 0;
  }

  const pinned = [...points];
  if (index >= 0) pinned[index] = { date, balance };
  return { points: pinned, index };
}
