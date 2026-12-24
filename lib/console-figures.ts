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
import { REPORTING_LAG_DAYS, totalsFor, addDaysIso, isoDate, lastReportableDate, type MetricRow } from './metrics';
import { leagueWindows, LEAGUE_WINDOW_DAYS } from './league';
import { hasFigures } from './year-on-year';
import { daysHeld } from './shop-figures';
import { lastMonthsOf, monthLabel, monthRangeOf, shiftMonth } from './monthly-figures';
import { adBands, adPeriod, type AdBand, type AdPeriod } from './console-visual';
import { onConsole } from './estate-list';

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
/** What was added up over one period, and how many of its days we hold in full. */
export interface PeriodSum extends Sums { days: number }
/** One shop's figures over any period asked for. */
export type SumOver = (from: string, to: string) => PeriodSum;
export interface TrendShop { retailerId: string; joinedOn: string; sum: SumOver; adStart?: string | null; adEnd?: string | null }

/** The latest `n` months that are over and that Google has finished revising, oldest first. */
export function wholeMonths(now: Date, n = CONSOLE_MONTHS): string[] {
  return lastMonthsOf(n + 2, now).filter((m) => monthRangeOf(m).to <= lastReportableDate(now)).slice(-n);
}

/** The rule for one period, over days already in hand. The database applies the same one (metric_period_sums), and is checked against this. */
export const sumOver = (rows: MetricRow[]): SumOver => (from, to) => ({ days: daysHeld(rows, from, to), ...pick(totalsFor(rows, from, to)) });

/** One shop's figures for each month held in full. */
function heldMonths(sum: SumOver): (month: string) => Sums | null {
  const known = new Map<string, Sums | null>();
  return (month) => {
    if (!known.has(month)) {
      const { from, to } = monthRangeOf(month), s = sum(from, to);
      known.set(month, s.days === Number(to.slice(8)) ? pick(s) : null);
    }
    return known.get(month)!;
  };
}
/** The four weeks up to the day before a shop joined, or up to the last day Google has finished with if that is sooner. */
const beforeWindow = (joinedOn: string, now: Date) => { const to = [addDaysIso(joinedOn, -1), lastReportableDate(now)].sort()[0]; return { from: addDaysIso(to, -27), to }; };
/** Those four weeks' figures. Null unless every day is held. */
export function weeksBefore(sum: SumOver, joinedOn: string, now: Date): BeforeWeeks | null {
  const { from, to } = beforeWindow(joinedOn, now), s = sum(from, to);
  return s.days === 28 ? { from, to, ...pick(s) } : null;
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
  const all = shops.map((s) => ({ ...s, held: heldMonths(s.sum), ad: adPeriod(s.adStart, s.adEnd, today) }));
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
    each: Object.fromEntries(all.map((s) => [s.retailerId, { joinedOn: s.joinedOn, before: weeksBefore(s.sum, s.joinedOn, now), ad: s.ad, months: longest.filter((m) => s.held(m)).map((m) => line([s], m)) }])),
  };
}

/** Shops asked about in one question. */
const SHOPS_AT_ONCE = 25;
/**
 * Read apart from the rest of the console, so the page never waits for the history.
 * The database adds up the days and sends back only the sums: three trips, one after
 * another, however many shops. Nothing is kept between visits, so it is never out of date.
 */
export async function loadMonthByMonth(db: { from(table: string): any; rpc(name: string, args: any): any }, tenantId: string, now: Date = new Date()): Promise<MonthByMonth> {
  const { data: retailers, error } = await db.from('retailers').select('id, user_id, list_status, exclude_from_count, ad_start_date, ad_end_date').eq('tenant_id', tenantId).order('id');
  if (error) throw new Error(`could not read the shops: ${error.message}`);
  const byUser = new Map<string, any>((retailers || []).filter((r: any) => onConsole(r) && r.user_id).map((r: any) => [r.user_id, r]));
  if (!byUser.size) return monthByMonth([], now);
  const { data: users, error: usersError } = await db.from('users').select('id, profiles ( id, created_at, google_location_name )').in('id', Array.from(byUser.keys()));
  if (usersError) throw new Error(`could not read the accounts: ${usersError.message}`);
  const joined = (users || []).map((u: any) => ({ r: byUser.get(u.id), p: u.profiles?.[0] })).filter((x: any) => x.r && x.p?.google_location_name);
  // The months shown and the year before each, and the four weeks before each shop joined.
  const months = wholeMonths(now, MOST_MONTHS + 12).map(monthRangeOf);
  const shops: TrendShop[] = [];
  const read = async (some: any[]) => {
    const asked = some.flatMap(({ r, p }) => {
      const joinedOn = isoDate(new Date(p.created_at)), sums = new Map<string, PeriodSum>();
      // A period nobody asked for is a mistake in this file, never a nought.
      shops.push({ retailerId: r.id, joinedOn, adStart: r.ad_start_date ?? null, adEnd: r.ad_end_date ?? null, sum: (from, to) => { const s = sums.get(from + to); if (!s) throw new Error(`the history was not read for ${from} to ${to}`); return s; } });
      return [...months, beforeWindow(joinedOn, now)].map((x) => ({ sums, id: p.id as string, ...x }));
    });
    const { data, error: failed } = await db.rpc('metric_period_sums', { p_periods: asked.map((x) => [x.id, x.from, x.to]) });
    if (failed) throw new Error(`could not add up the history: ${failed.message}`);
    if (!Array.isArray(data) || data.length !== asked.length) throw new Error('could not add up the history: the answer was incomplete');
    asked.forEach((x, i) => { const [days, views, calls, directions, websiteClicks] = data[i].map(Number); x.sums.set(x.from + x.to, { days, views, calls, directions, websiteClicks }); });
  };
  await Promise.all(Array.from({ length: Math.ceil(joined.length / SHOPS_AT_ONCE) }, (_, i) => read(joined.slice(i * SHOPS_AT_ONCE, (i + 1) * SHOPS_AT_ONCE))));
  return monthByMonth(shops, now);
}

/** The first day a shop that joined on `joinedOn` can be ranked: four full weeks, plus Google's few days' delay. */
export function firstRankable(joinedOn: string): string { return addDaysIso(joinedOn, LEAGUE_WINDOW_DAYS - 1 + REPORTING_LAG_DAYS); }
