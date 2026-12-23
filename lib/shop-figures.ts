/**
 * A shop's own Google figures, month by month, for Home and for the read-only view
 * on /admin/pilot. Read from the daily figures we already hold (daily_metrics):
 * nothing is asked of Google and nothing is stored.
 *
 * Only whole months are shown (lib/monthly-figures.ts `complete`): never the month
 * we are in, one Google is still revising, or one its history only partly covers.
 * Google gives us about 540 days, so a new shop starts with 17 whole months and
 * reaches 18 a few weeks later. A month we do not hold is left out, not shown as nought.
 */
import { loadMetricRows, isoDate, type MetricRow, type MetricsDb } from './metrics';
import { lastMonthsOf, monthFigures, monthRangeOf } from './monthly-figures';

export const HISTORY_MONTHS = 18;

export interface ShopMonth { month: string; label: string; views: number; calls: number; directions: number; websiteClicks: number }

/** Whole months only, newest first. */
export function shopMonths(rows: MetricRow[], now: Date = new Date()): ShopMonth[] {
  return lastMonthsOf(HISTORY_MONTHS + 1, now).slice(0, -1).map((m) => monthFigures(rows, m, now)).filter((f) => f.complete)
    .map(({ month, label, views, calls, directions, websiteClicks }) => ({ month, label, views, calls, directions, websiteClicks })).reverse();
}

/** Every stored day the months above need, up to today. Three months at a time and side by side, so each read is one page. */
export async function loadShopRows(db: MetricsDb, profileId: string, now: Date = new Date()): Promise<MetricRow[]> {
  const months = lastMonthsOf(HISTORY_MONTHS + 1, now);
  const reads: Array<Promise<MetricRow[]>> = [];
  for (let i = 0; i < months.length; i += 3) {
    const last = months[Math.min(i + 2, months.length - 1)];
    const to = monthRangeOf(last).to;
    reads.push(loadMetricRows(db, profileId, monthRangeOf(months[i]).from, to < isoDate(now) ? to : isoDate(now)));
  }
  return (await Promise.all(reads)).flat();
}
