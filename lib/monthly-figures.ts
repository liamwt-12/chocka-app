/**
 * A shop's Google figures by calendar month, ready to show later (the console, the
 * report). Read from the daily figures we already store (daily_metrics); nothing
 * new is fetched and nothing is stored. Pure apart from the loader at the end.
 *
 * What a month holds: Search and Maps impressions (each split mobile and desktop),
 * calls, direction requests, website clicks, messaging clicks, bookings, all actions,
 * actions per 100 views, and Search's share of views. Each month can be compared with
 * the month before and with the same month a year earlier.
 *
 * Honest by construction: a month counts as complete only once Google's reporting lag
 * has passed and it has at least MIN_DAYS_IN_MONTH days of figures; comparisons are
 * made only between complete months; a ratio needs at least MIN_VIEWS_FOR_RATIO views;
 * totals across shops always carry how many shops they are across. Google does not tell us where visitors came from, who called,
 * or what happened next; none of that is here.
 */
import { lastReportableDate, loadMetricRows, type MetricRow, type MetricsDb } from './metrics';

/** A shop's month only counts as complete with at least this many days of figures. (The console asks for every day: lib/network-summary.ts, lib/console-figures.ts.) */
export const MIN_DAYS_IN_MONTH = 20;

/** Below this many views in a month, "actions per 100 views" is too noisy to show. */
export const MIN_VIEWS_FOR_RATIO = 100;

export interface MonthFigures {
  month: string;            // YYYY-MM
  label: string;            // "November 2026"
  daysWithData: number;
  complete: boolean;
  search: { mobile: number; desktop: number; total: number };
  maps: { mobile: number; desktop: number; total: number };
  views: number;
  calls: number;
  directions: number;
  websiteClicks: number;
  messagingClicks: number;
  bookings: number;
  /** Calls, direction requests, website clicks, messaging clicks and bookings. */
  actions: number;
  /** Actions per 100 views, one decimal place; null below MIN_VIEWS_FOR_RATIO views. */
  actionsPer100Views: number | null;
  /** Share of views that came from Search rather than Maps, whole per cent; null with no views. */
  searchSharePct: number | null;
}

export type Field = 'views' | 'calls' | 'directions' | 'websiteClicks' | 'messagingClicks' | 'bookings' | 'actions';
export const FIELDS: Field[] = ['views', 'calls', 'directions', 'websiteClicks', 'messagingClicks', 'bookings', 'actions'];

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthRangeOf(month: string): { from: string; to: string } {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  return { from: `${month}-01`, to: `${month}-${String(daysIn(y, m)).padStart(2, '0')}` };
}
/** The last `n` calendar months, oldest first, ending with the month `now` is in. */
export function lastMonthsOf(n: number, now: Date = new Date()): string[] {
  const cur = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return Array.from({ length: n }, (_, i) => shiftMonth(cur, i - n + 1));
}

export function monthFigures(rows: MetricRow[], month: string, now: Date = new Date()): MonthFigures {
  const { from, to } = monthRangeOf(month);
  const sum: Record<string, number> = {};
  const days = new Set<string>();
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    days.add(r.date);
    sum[r.metric] = (sum[r.metric] || 0) + r.value;
  }
  const g = (k: string) => sum[k] || 0;
  const search = { mobile: g('BUSINESS_IMPRESSIONS_MOBILE_SEARCH'), desktop: g('BUSINESS_IMPRESSIONS_DESKTOP_SEARCH'), total: 0 };
  const maps = { mobile: g('BUSINESS_IMPRESSIONS_MOBILE_MAPS'), desktop: g('BUSINESS_IMPRESSIONS_DESKTOP_MAPS'), total: 0 };
  search.total = search.mobile + search.desktop; maps.total = maps.mobile + maps.desktop;
  const views = search.total + maps.total;
  const calls = g('CALL_CLICKS'), directions = g('BUSINESS_DIRECTION_REQUESTS'), websiteClicks = g('WEBSITE_CLICKS'), messagingClicks = g('MESSAGING_CLICKS'), bookings = g('BUSINESS_BOOKINGS');
  const actions = calls + directions + websiteClicks + messagingClicks + bookings;
  return {
    month, label: monthLabel(month), daysWithData: days.size,
    complete: to <= lastReportableDate(now) && days.size >= MIN_DAYS_IN_MONTH,
    search, maps, views, calls, directions, websiteClicks, messagingClicks, bookings, actions,
    actionsPer100Views: views >= MIN_VIEWS_FOR_RATIO ? Math.round((actions / views) * 1000) / 10 : null,
    searchSharePct: views > 0 ? Math.round((search.total / views) * 100) : null,
  };
}

/** Change from `before` to `now`, whole per cent; null unless both months are complete and `before` is above zero. */
export function pctChange(now: MonthFigures | null | undefined, before: MonthFigures | null | undefined, field: Field): number | null {
  if (!now?.complete || !before?.complete) return null;
  const b = before[field], a = now[field];
  return b > 0 ? Math.round(((a - b) / b) * 100) : null;
}

export interface MonthWithComparisons {
  figures: MonthFigures;
  lastMonth: MonthFigures | null;
  sameMonthLastYear: MonthFigures | null;
  vsLastMonth: Record<Field, number | null>;
  vsLastYear: Record<Field, number | null>;
}

/** Every month asked for, each with the month before and the same month last year. */
export function monthlySeries(rows: MetricRow[], months: string[], now: Date = new Date()): MonthWithComparisons[] {
  const cache = new Map<string, MonthFigures>();
  const fig = (m: string) => { if (!cache.has(m)) cache.set(m, monthFigures(rows, m, now)); return cache.get(m)!; };
  const hasAny = (f: MonthFigures) => f.daysWithData > 0;
  return months.map((m) => {
    const figures = fig(m), prev = fig(shiftMonth(m, -1)), ly = fig(shiftMonth(m, -12));
    const cmp = (other: MonthFigures) => Object.fromEntries(FIELDS.map((k) => [k, pctChange(figures, other, k)])) as Record<Field, number | null>;
    return { figures, lastMonth: hasAny(prev) ? prev : null, sameMonthLastYear: hasAny(ly) ? ly : null, vsLastMonth: cmp(prev), vsLastYear: cmp(ly) };
  });
}

export interface NetworkMonth { month: string; label: string; shops: number; totals: Omit<MonthFigures, 'month' | 'label' | 'daysWithData' | 'complete'> }

/** One month added up across shops: complete months only, or null when no shop has one. */
export function networkMonth(perShop: MonthFigures[]): NetworkMonth | null {
  const ok = perShop.filter((f) => f.complete);
  if (!ok.length) return null;
  const add = (pick: (f: MonthFigures) => number) => ok.reduce((n, f) => n + pick(f), 0);
  const search = { mobile: add((f) => f.search.mobile), desktop: add((f) => f.search.desktop), total: add((f) => f.search.total) };
  const maps = { mobile: add((f) => f.maps.mobile), desktop: add((f) => f.maps.desktop), total: add((f) => f.maps.total) };
  const views = search.total + maps.total, actions = add((f) => f.actions);
  return {
    month: ok[0].month, label: ok[0].label, shops: ok.length,
    totals: {
      search, maps, views, calls: add((f) => f.calls), directions: add((f) => f.directions), websiteClicks: add((f) => f.websiteClicks),
      messagingClicks: add((f) => f.messagingClicks), bookings: add((f) => f.bookings), actions,
      actionsPer100Views: views >= MIN_VIEWS_FOR_RATIO ? Math.round((actions / views) * 1000) / 10 : null,
      searchSharePct: views > 0 ? Math.round((search.total / views) * 100) : null,
    },
  };
}

/** Read the daily figures needed for these months and their comparisons (13 months before the first). */
export async function loadMonthlySeries(db: MetricsDb, profileId: string, months: string[], now: Date = new Date()): Promise<MonthWithComparisons[]> {
  if (!months.length) return [];
  const from = monthRangeOf(shiftMonth(months[0], -12)).from;
  const to = monthRangeOf(months[months.length - 1]).to;
  return monthlySeries(await loadMetricRows(db, profileId, from, to), months, now);
}
