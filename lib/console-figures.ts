/**
 * Google's figures added up across the connected shops, for the console: the latest
 * four weeks against the same weeks last year, and up to eighteen whole months.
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
import { HISTORY_DAYS, REPORTING_LAG_DAYS, totalsFor, addDaysIso, isoDate, lastReportableDate, loadMetricRows, type MetricRow } from './metrics';
import { leagueWindows, LEAGUE_WINDOW_DAYS } from './league';
import { hasFigures } from './year-on-year';
import { daysHeld } from './shop-figures';
import { lastMonthsOf, monthFigures, monthLabel, monthRangeOf, shiftMonth } from './monthly-figures';
import { adBands, adPeriod, type AdBand, type AdPeriod } from './console-visual';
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

// ── Month by month ───────────────────────────────────────────────────────────

/** A shop needs the latest twelve whole months to be counted; up to eighteen are shown. */
export const CONSOLE_MONTHS = 12;
export const MOST_MONTHS = 18;
/** `lastYear`: the same month a year earlier, for the same shops. Null unless every one of them has it. */
export interface MonthLine extends Sums { month: string; label: string; lastYear: Sums | null }
/** The last four weeks before a shop joined. */
export interface BeforeWeeks extends Sums { from: string; to: string }
export interface ShopTrend { joinedOn: string; before: BeforeWeeks | null; ad: AdPeriod | null; /** Oldest first. A month not held in full is left out, never nought. */ months: MonthLine[] }
export interface MonthByMonth {
  shops: number; connected: number;
  /** When the first of the shops counted joined, and when each did. */
  firstJoined: string | null; joins: string[];
  /** Newest first. */
  months: MonthLine[];
  /** When any of the shops counted had ads, and how many did. */
  ads: AdBand[];
  /** Each connected shop's own months, by its record. */
  each: Record<string, ShopTrend>;
  today: string;
}
export interface TrendShop { retailerId: string; joinedOn: string; rows: MetricRow[]; adStart?: string | null; adEnd?: string | null }

/** The latest `n` months that are over and that Google has finished revising, oldest first. */
export function wholeMonths(now: Date, n = CONSOLE_MONTHS): string[] {
  return lastMonthsOf(n + 2, now).filter((m) => monthRangeOf(m).to <= lastReportableDate(now)).slice(-n);
}

/** One shop's figures for each month held in full. */
function heldMonths(rows: MetricRow[], now: Date): (month: string) => Sums | null {
  const byMonth = new Map<string, MetricRow[]>();
  for (const r of rows) { const m = r.date.slice(0, 7); const list = byMonth.get(m); if (list) list.push(r); else byMonth.set(m, [r]); }
  const known = new Map<string, Sums | null>();
  return (month) => {
    if (!known.has(month)) {
      const own = byMonth.get(month) || [], { from, to } = monthRangeOf(month);
      known.set(month, daysHeld(own, from, to) === Number(to.slice(8)) ? pick(monthFigures(own, month, now)) : null);
    }
    return known.get(month)!;
  };
}
/** The four weeks up to the day before a shop joined, or up to the last day Google has finished with if that is sooner. Null unless every day is held. */
export function weeksBefore(rows: MetricRow[], joinedOn: string, now: Date): BeforeWeeks | null {
  const to = [addDaysIso(joinedOn, -1), lastReportableDate(now)].sort()[0], from = addDaysIso(to, -27);
  return daysHeld(rows, from, to) === 28 ? { from, to, ...pick(totalsFor(rows, from, to)) } : null;
}
/** Noughts from before a listing existed are not "last year" (lib/year-on-year.ts). */
const real = (s: Sums | null) => (s && s.views + s.calls + s.directions + s.websiteClicks > 0 ? s : null);

/**
 * The same shops in every row: only those whose every day we hold, so a row never moves
 * because a shop dropped in or out. It goes back as far as ALL of them do, twelve months
 * at least and eighteen at most.
 */
export function monthByMonth(shops: TrendShop[], now: Date): MonthByMonth {
  const longest = wholeMonths(now, MOST_MONTHS), today = isoDate(now);
  const all = shops.map((s) => ({ ...s, held: heldMonths(s.rows, now), ad: adPeriod(s.adStart, s.adEnd, today) }));
  const whole = all.filter((s) => longest.slice(-CONSOLE_MONTHS).every((m) => s.held(m)));
  let n = CONSOLE_MONTHS;
  while (n < MOST_MONTHS && whole.every((s) => s.held(longest[MOST_MONTHS - n - 1]))) n++;
  const line = (list: typeof all, m: string): MonthLine => {
    const before = list.map((s) => real(s.held(shiftMonth(m, -12))));
    return { month: m, label: monthLabel(m), ...add(list.map((s) => s.held(m)!)), lastYear: before.every(Boolean) ? add(before as Sums[]) : null };
  };
  return {
    shops: whole.length, connected: shops.length, today,
    firstJoined: whole.map((s) => s.joinedOn).sort()[0] ?? null, joins: whole.map((s) => s.joinedOn).sort(),
    months: whole.length ? longest.slice(-n).map((m) => line(whole, m)).reverse() : [],
    ads: adBands(whole.flatMap((s) => (s.ad ? [s.ad] : []))),
    each: Object.fromEntries(all.map((s) => [s.retailerId, { joinedOn: s.joinedOn, before: weeksBefore(s.rows, s.joinedOn, now), ad: s.ad, months: longest.filter((m) => s.held(m)).map((m) => line([s], m)) }])),
  };
}

/** Read apart from the rest of the console, so the page never waits for the history. */
export async function loadMonthByMonth(db: { from(table: string): any }, tenantId: string, now: Date = new Date(), atOnce = 50): Promise<MonthByMonth> {
  const { data: retailers, error } = await db.from('retailers').select('id, user_id, list_status, exclude_from_count, ad_start_date, ad_end_date').eq('tenant_id', tenantId).order('id');
  if (error) throw new Error(`could not read the shops: ${error.message}`);
  const byUser = new Map<string, any>((retailers || []).filter((r: any) => onConsole(r) && r.user_id).map((r: any) => [r.user_id, r]));
  if (!byUser.size) return monthByMonth([], now);
  const { data: users, error: usersError } = await db.from('users').select('id, profiles ( id, created_at, google_location_name )').in('id', Array.from(byUser.keys()));
  if (usersError) throw new Error(`could not read the accounts: ${usersError.message}`);
  const joined = (users || []).map((u: any) => ({ r: byUser.get(u.id), p: u.profiles?.[0] })).filter((x: any) => x.r && x.p?.google_location_name);
  // The months shown and the year before each. Three months at a time, so each read is one page.
  const months = wholeMonths(now, MOST_MONTHS + 12);
  const spans = Array.from({ length: months.length / 3 }, (_, i) => ({ from: monthRangeOf(months[i * 3]).from, to: monthRangeOf(months[i * 3 + 2]).to }));
  const limit = limiter(atOnce);
  const shops: TrendShop[] = await Promise.all(joined.map(async ({ r, p }: any) => {
    const joinedOn = isoDate(new Date(p.created_at));
    // Nothing is stored from before Google's own history began, so it is not asked for.
    const earliest = addDaysIso(joinedOn, -(HISTORY_DAYS + 7));
    // A shop that has only just joined: the days before it did are later than the last whole month.
    const lastMonth = spans[spans.length - 1].to, soon = joinedOn > addDaysIso(lastMonth, 1) ? [{ from: addDaysIso(lastMonth, 1), to: lastReportableDate(now) }] : [];
    return { retailerId: r.id, joinedOn, adStart: r.ad_start_date ?? null, adEnd: r.ad_end_date ?? null,
      rows: (await Promise.all([...spans.filter((x) => x.to >= earliest), ...soon.filter((x) => x.to >= x.from)].map((x) => limit(() => loadMetricRows(db, p.id, x.from, x.to))))).flat() };
  }));
  return monthByMonth(shops, now);
}

/** The first day a shop that joined on `joinedOn` can be ranked: four full weeks, plus Google's few days' delay. */
export function firstRankable(joinedOn: string): string { return addDaysIso(joinedOn, LEAGUE_WINDOW_DAYS - 1 + REPORTING_LAG_DAYS); }
