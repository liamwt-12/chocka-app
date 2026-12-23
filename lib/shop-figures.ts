/**
 * A shop's own Google figures, month by month, for Home and for the read-only view
 * on /admin/pilot. Read from the daily figures we already hold (daily_metrics):
 * nothing is asked of Google and nothing is stored.
 *
 * Only whole months are shown: never the month we are in, one Google is still revising,
 * or one with even a day missing. That is stricter than the 20 days the network totals
 * accept (lib/monthly-figures.ts `complete`), because a shop is told "whole months only".
 * Google gives us about 540 days, so a new shop starts with 16 or 17 whole months and
 * reaches 18 later. A month we do not hold in full is left out, not shown as nought.
 */
import { loadMetricRows, isoDate, type MetricRow, type MetricsDb } from './metrics';
import { lastMonthsOf, monthFigures, monthRangeOf } from './monthly-figures';

export const HISTORY_MONTHS = 18;

/** Every figure the table adds up. A day counts as held only when we have all of them. */
const SHOWN: string[] = ['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'CALL_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', 'WEBSITE_CLICKS'];

/** How many days from `from` to `to`, inclusive, we hold in full. */
export function daysHeld(rows: MetricRow[], from: string, to: string): number {
  const got = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.date < from || r.date > to || !SHOWN.includes(r.metric)) continue;
    if (!got.has(r.date)) got.set(r.date, new Set());
    got.get(r.date)!.add(r.metric);
  }
  return Array.from(got.values()).filter((s) => s.size === SHOWN.length).length;
}

const wholeMonth = (rows: MetricRow[], month: string) => { const { from, to } = monthRangeOf(month); return daysHeld(rows, from, to) === Number(to.slice(8)); };

export interface ShopMonth { month: string; label: string; views: number; calls: number; directions: number; websiteClicks: number }

/** Whole months only, newest first. */
export function shopMonths(rows: MetricRow[], now: Date = new Date()): ShopMonth[] {
  return lastMonthsOf(HISTORY_MONTHS + 1, now).slice(0, -1).map((m) => monthFigures(rows, m, now)).filter((f) => f.complete && wholeMonth(rows, f.month))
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
