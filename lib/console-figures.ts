/**
 * Google's figures added up across the connected shops, for the console: the latest
 * four weeks against the same weeks last year, and twelve whole months.
 *
 * NO MINIMUM NUMBER OF SHOPS. The Shops table on the same page already shows Tarkett
 * each shop's own calls, directions and website clicks, so hiding the sum protected
 * nobody. In return it always says how many shops it is across, never "the network".
 * (Review requests keep their three-shop rule: lib/network-summary.ts.)
 *
 * HONEST BY CONSTRUCTION. A shop is counted only when we hold every day of the period,
 * so a gap can never read as a fall; a shop left out is said to be. Counts only, no
 * percentages. And weeks from before a shop joined are said to be: they show where it
 * started, not what we did.
 */
import { REPORTING_LAG_DAYS, totalsFor, addDaysIso, isoDate, lastReportableDate, loadMetricRows, type MetricRow } from './metrics';
import { leagueWindows, LEAGUE_WINDOW_DAYS } from './league';
import { hasFigures } from './year-on-year';
import { daysHeld } from './shop-figures';
import { lastMonthsOf, monthFigures, monthRangeOf, networkMonth } from './monthly-figures';
import { onConsole } from './estate-list';
import { limiter } from './limit';

export interface Sums { views: number; calls: number; directions: number; websiteClicks: number }
export interface FourWeeks {
  from: string; to: string; lastYearFrom: string; lastYearTo: string;
  /** Shops counted, of all those connected. */
  shops: number; connected: number;
  /** Of those left out: shops whose figures could not be read just now, which is not the same as days we do not hold. */
  unread: number;
  total: Sums;
  /** The shops that also have every day of the same weeks last year: both sums are across the same shops. */
  compared: { shops: number; now: Sums; lastYear: Sums } | null;
  /** Of the shops counted: joined after these weeks ended, and joined part of the way through. */
  joinedAfter: number; joinedDuring: number;
}

const pick = (t: Sums): Sums => ({ views: t.views, calls: t.calls, directions: t.directions, websiteClicks: t.websiteClicks });
const add = (list: Sums[]): Sums => list.reduce<Sums>((a, b) => ({ views: a.views + b.views, calls: a.calls + b.calls, directions: a.directions + b.directions, websiteClicks: a.websiteClicks + b.websiteClicks }), { views: 0, calls: 0, directions: 0, websiteClicks: 0 });

/** `rows` null: that shop's figures could not be read. Null when no shop has all four weeks. */
export function fourWeeks(shops: Array<{ joinedOn: string; rows: MetricRow[] | null }>, now: Date): FourWeeks | null {
  const w = leagueWindows(isoDate(now), now);
  const counted = shops.filter((s) => s.rows && daysHeld(s.rows, w.recentFrom, w.recentTo) === LEAGUE_WINDOW_DAYS)
    .map((s) => {
      const ly = totalsFor(s.rows!, w.lastYearFrom, w.lastYearTo);
      // Noughts from before a listing existed are not "last year" (lib/year-on-year.ts).
      const has = daysHeld(s.rows!, w.lastYearFrom, w.lastYearTo) === LEAGUE_WINDOW_DAYS && hasFigures(ly, LEAGUE_WINDOW_DAYS);
      return { joinedOn: s.joinedOn, now: pick(totalsFor(s.rows!, w.recentFrom, w.recentTo)), lastYear: has ? pick(ly) : null };
    });
  if (!counted.length) return null;
  const both = counted.filter((s) => s.lastYear);
  return {
    from: w.recentFrom, to: w.recentTo, lastYearFrom: w.lastYearFrom, lastYearTo: w.lastYearTo,
    shops: counted.length, connected: shops.length, unread: shops.filter((s) => !s.rows).length, total: add(counted.map((s) => s.now)),
    compared: both.length ? { shops: both.length, now: add(both.map((s) => s.now)), lastYear: add(both.map((s) => s.lastYear!)) } : null,
    joinedAfter: counted.filter((s) => s.joinedOn > w.recentTo).length,
    joinedDuring: counted.filter((s) => s.joinedOn > w.recentFrom && s.joinedOn <= w.recentTo).length,
  };
}

// ── Twelve months, month by month ────────────────────────────────────────────

export const CONSOLE_MONTHS = 12;
export interface MonthLine extends Sums { month: string; label: string }
export interface MonthByMonth { shops: number; connected: number; /** When the first of the shops counted joined. */ firstJoined: string | null; /** Newest first. */ months: MonthLine[] }

/** The latest twelve months that are over and that Google has finished revising, oldest first. */
export function wholeMonths(now: Date): string[] {
  return lastMonthsOf(CONSOLE_MONTHS + 2, now).filter((m) => monthRangeOf(m).to <= lastReportableDate(now)).slice(-CONSOLE_MONTHS);
}

/** The same shops in every row: only those whose every day we hold, so a row never moves because a shop dropped in or out. */
export function monthByMonth(shops: Array<{ joinedOn: string; rows: MetricRow[] }>, now: Date): MonthByMonth {
  const months = wholeMonths(now);
  const whole = shops.filter((s) => months.every((m) => { const { from, to } = monthRangeOf(m); return daysHeld(s.rows, from, to) === Number(to.slice(8)); }));
  return {
    shops: whole.length, connected: shops.length, firstJoined: whole.map((s) => s.joinedOn).sort()[0] ?? null,
    months: !whole.length ? [] : months.map((m) => { const x = networkMonth(whole.map((s) => monthFigures(s.rows, m, now)))!; return { month: m, label: x.label, ...pick(x.totals) }; }).reverse(),
  };
}

/** Read apart from the rest of the console, so the page never waits for a year of daily figures. */
export async function loadMonthByMonth(db: { from(table: string): any }, tenantId: string, now: Date = new Date(), atOnce = 50): Promise<MonthByMonth> {
  const { data: retailers, error } = await db.from('retailers').select('id, user_id, list_status, exclude_from_count').eq('tenant_id', tenantId).order('id');
  if (error) throw new Error(`could not read the shops: ${error.message}`);
  const userIds = (retailers || []).filter((r: any) => onConsole(r) && r.user_id).map((r: any) => r.user_id);
  if (!userIds.length) return { shops: 0, connected: 0, firstJoined: null, months: [] };
  const { data: users, error: usersError } = await db.from('users').select('id, profiles ( id, created_at, google_location_name )').in('id', userIds);
  if (usersError) throw new Error(`could not read the accounts: ${usersError.message}`);
  const profiles = (users || []).map((u: any) => u.profiles?.[0]).filter((p: any) => p?.google_location_name);
  const months = wholeMonths(now);
  const limit = limiter(atOnce);
  // Three months at a time, so each read is one page.
  const spans = [0, 3, 6, 9].map((i) => ({ from: monthRangeOf(months[i]).from, to: monthRangeOf(months[i + 2]).to }));
  const shops: Array<{ joinedOn: string; rows: MetricRow[] }> = await Promise.all(profiles.map(async (p: any) => ({
    joinedOn: isoDate(new Date(p.created_at)),
    rows: (await Promise.all(spans.map((x) => limit(() => loadMetricRows(db, p.id, x.from, x.to))))).flat(),
  })));
  return monthByMonth(shops, now);
}

/** The first day a shop that joined on `joinedOn` can be ranked: four full weeks, plus Google's few days' delay. */
export function firstRankable(joinedOn: string): string { return addDaysIso(joinedOn, LEAGUE_WINDOW_DAYS - 1 + REPORTING_LAG_DAYS); }
