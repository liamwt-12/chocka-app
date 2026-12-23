/**
 * The monthly network summary for the funder's marketing team: one page that
 * says how the network is doing without anybody having to add up a table of
 * shops.
 *
 * It is built from what the console already loads, plus each shop's figures
 * for the last complete month, the same month a year earlier, and the month
 * before.
 *
 * THE COMPARISON IS WITH THE SAME MONTH LAST YEAR (lib/year-on-year.ts), for
 * the same shops, per day. December against November mostly measures
 * Christmas; December against last December does not. Only when too few
 * shops have last year's figures does it fall back to the month before, and
 * then it says so. Everything on it is either a
 * NETWORK TOTAL (a sum across shops, which is what the privacy notice says the
 * funder sees) or something the console already shows per shop (status, an
 * improvement band, ad dates). It adds no new per-shop raw figure.
 *
 * What it never does: claim a cause. Totals are "what happened across the
 * network", improvement is "against the same weeks last year", and ads
 * are "change alongside", exactly as elsewhere.
 *
 * Pure: takes loaded data, returns the summary.
 */
import { MIN_BASE_FOR_PERCENT } from './ad-comparison';
import type { MetricTotals } from './metrics';
import type { ConsoleShop } from './console-data';
import type { LeagueEntry } from './league';
import { networkReviews, type NetworkReviews, type ShopReviews } from './review-snapshot';
import { hasFigures } from './year-on-year';

/**
 * Review requests only: no total from fewer shops than this, because they are about
 * shops' customers and no single shop's numbers are shown anywhere. Google's figures
 * have NO minimum since December 2026: the Shops table on the same console already gives
 * each shop's own, so the rule hid the sum while showing the parts. They always say how
 * many shops they are across instead.
 */
export const MIN_SHOPS_FOR_TOTALS = 3;

export interface MonthFigures { views: number; calls: number; websiteClicks: number; directions: number }
export interface NetworkLine {
  label: string;
  /** Every shop with a full month of figures. */
  thisMonth: number;
  /** The shops that can be compared: this month, and the earlier one. Null when there is no comparison. */
  sameShopsThisMonth: number | null;
  /** The same shops in the earlier month: the same month last year, or the month before (see totals.basis). */
  before: number | null;
  /** Per day, so a short month against a long one is not a fall. */
  change: number | null;
}
/** What the totals are compared with. Null when there is no comparison yet. */
export type TotalsBasis = 'last_year' | 'month_before' | null;

export interface NetworkSummary {
  /** The last complete month, as "November 2026". */
  monthLabel: string;
  shops: { total: number; live: number; /** Of the live shops, how many have nothing switched on or are paused. */ liveQuiet: number; connectedNotLive: number; /** Null when the links could not be read. */ invited: number | null; notInvited: number | null };
  /** Network totals for the month, with the month before where it can be compared like for like. */
  totals: { lines: NetworkLine[]; shopsCounted: number; shopsCompared: number; note: string; /** Every shop counted was with us for the whole month. */ settled: boolean; basis: TotalsBasis; /** "November 2025", or "the month before". */ beforeLabel: string | null };
  /** How shops are doing against their own starting point. */
  improvement: { rising: number; steady: number; falling: number; tooEarly: number; /** Joined shops whose figures could not be read just now. */ unread: number; medianActionsChange: number | null };
  /** Shops with ads: spend (as text) and what changed alongside. */
  ads: { shops: Array<{ name: string; town: string | null; from: string; spend: string | null; label: string; detail: string; flag: boolean }>; withSpend: number; clearRise: number; noClearChange: number; tooEarlyOrFew: number; flagged: number };
  topMovers: Array<{ name: string; town: string | null; band: string; actionsChange: number | null }>;
  /** The network's rating and the share of its reviews answered, from live shops (lib/review-snapshot.ts). Tarkett only, so no three-shop floor. */
  reviews: NetworkReviews;
  /** Shops that are invited or connected and not live, by reason. No contact details. */
  notLive: { total: number; byReason: Array<{ label: string; count: number }> };
}

/** `daysWithData` here is the days we hold in FULL (lib/shop-figures.ts daysHeld), as on the Shops tab. */
export interface ShopMonth { retailerId: string; /** When the shop joined, so a month from before that is said to be. */ joinedOn?: string; thisMonth: MetricTotals; lastMonth: MetricTotals; /** The same calendar month a year earlier. Absent means no figures. */ sameMonthLastYear?: MetricTotals }
/** The months being compared, and whether Google's figures for the latest one are all in yet. */
export interface MonthSpan { label: string; /** Its first and last day. */ from?: string; to?: string; days: number; daysBefore: number; complete: boolean; /** The same month a year earlier: its name and length. */ lastYearLabel?: string; daysLastYear?: number }

const figures = (t: MetricTotals): MonthFigures => ({ views: t.views, calls: t.calls, websiteClicks: t.websiteClicks, directions: t.directions });

export function buildNetworkSummary(
  shops: ConsoleShop[],
  league: { ranked: LeagueEntry[] },
  months: ShopMonth[],
  span: MonthSpan | string,
  reviews: ShopReviews[] = [],
  now: Date = new Date(),
  /** What could not be read: how many connected shops' figures, and whether the links. Said, never shown as none. */
  unread: { figures?: number; links?: boolean } = {},
): NetworkSummary {
  const m: MonthSpan = typeof span === 'string' ? { label: span, days: 30, daysBefore: 30, complete: true } : span;
  const monthLabel = m.label;
  const count = (state: string) => shops.filter((s) => s.pilotState === state).length;

  // Totals: every shop with a full month of figures, which means EVERY day, the same
  // as on the Shops tab, and nothing until Google's last days for the month are in.
  // The comparison uses only shops with every day of BOTH months, so one with a gap
  // cannot make the total look as if it grew; and it is per day, so a short month
  // against a long one is not a fall. It is with the same month last year when any
  // shop has that, and with the month before only when none does.
  const counted = m.complete ? months.filter((x) => x.thisMonth.daysWithData >= m.days) : [];
  const daysLastYear = m.daysLastYear ?? m.days;
  const comparableSet = (list: ShopMonth[]) => list.length > 0;
  // "Has last year" means real figures: a month of noughts from before a listing existed would otherwise
  // make a newer shop look like growth, the very thing comparing the same shops is meant to prevent.
  const withLastYear = counted.filter((x) => !!x.sameMonthLastYear && hasFigures(x.sameMonthLastYear, daysLastYear));
  const withMonthBefore = counted.filter((x) => x.lastMonth.daysWithData >= m.daysBefore);
  const basis: TotalsBasis = comparableSet(withLastYear) ? 'last_year' : comparableSet(withMonthBefore) ? 'month_before' : null;
  const both = basis === 'last_year' ? withLastYear : basis === 'month_before' ? withMonthBefore : [];
  const earlier = (x: ShopMonth) => (basis === 'last_year' ? x.sameMonthLastYear! : x.lastMonth);
  const earlierDays = basis === 'last_year' ? daysLastYear : m.daysBefore;
  const beforeLabel = basis === 'last_year' ? (m.lastYearLabel ?? 'the same month last year') : basis === 'month_before' ? 'the month before' : null;
  const sum = (list: ShopMonth[], pick: (x: ShopMonth) => MetricTotals, key: keyof MonthFigures) => list.reduce((t, x) => t + figures(pick(x))[key], 0);
  const LINES: Array<[keyof MonthFigures, string]> = [['views', 'Times shops were seen on Google'], ['calls', 'Calls from listings'], ['websiteClicks', 'Website clicks'], ['directions', 'Direction requests']];
  const lines: NetworkLine[] = !counted.length ? [] : LINES.map(([key, label]) => {
    const now = sum(counted, (x) => x.thisMonth, key);
    if (!both.length) return { label, thisMonth: now, sameShopsThisMonth: null, before: null, change: null };
    const sameNow = sum(both, (x) => x.thisMonth, key), before = sum(both, earlier, key);
    const change = before < MIN_BASE_FOR_PERCENT ? null : Math.round(((sameNow / m.days) / (before / earlierDays) - 1) * 100);
    return { label, thisMonth: now, sameShopsThisMonth: sameNow, before, change };
  });
  const n = counted.length;
  const across = `Across the ${n} connected shop${n === 1 ? '' : 's'} with a full month of figures.`;
  const sameShops = both.length === n ? across : `${across} The comparison uses the ${both.length} that ${both.length === 1 ? 'has' : 'have'} both months in full, so shops with a gap in their figures do not look like growth.`;
  // A month from before a shop joined is where it started, not what we did.
  const after = counted.filter((x) => x.joinedOn && m.to && x.joinedOn > m.to).length;
  const notWhole = counted.filter((x) => x.joinedOn && m.from && x.joinedOn > m.from).length;
  const started = !notWhole ? '' : after === n ? ` ${m.label} is from before ${n === 1 ? 'it' : 'they'} joined, so it shows where ${n === 1 ? 'it' : 'they'} started.` : ` ${notWhole} of ${n} joined during or after ${m.label}, so part of this is from before they joined.`;
  const lost = unread.figures || 0;
  const missing = !lost ? '' : ` Google's figures for ${lost} connected shop${lost === 1 ? '' : 's'} could not be read just now, so ${lost === 1 ? 'it is' : 'they are'} not in this total.`;
  const note = !m.complete ? `Google's figures for the last few days of ${m.label} are not all in yet, so there is no total for the month until they are.`
    : !n && lost && !months.length ? 'Google\'s figures could not be read just now, so there is no total.'
    : !n ? `No shop ${lost ? 'we could read ' : ''}has a full month of figures yet.${missing}`
    : `${both.length ? sameShops : across}${missing}${started} ${basis === 'last_year' ? `Compared with ${beforeLabel} for the same shops, per day, so the time of year is not counted as a change.`
    : basis === 'month_before' ? 'No shop has figures from the same month last year, so this is compared with the month before, per day. The time of year affects that comparison.'
    : 'No comparison yet: no shop has a second full month to compare with.'}`;

  const bands = league.ranked.map((e) => e.band as string);
  const changes = league.ranked.map((e) => e.actionsChange).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b);
  const participating = shops.filter((s) => s.participating);
  const median = changes.length ? (changes.length % 2 ? changes[(changes.length - 1) / 2] : Math.round((changes[changes.length / 2 - 1] + changes[changes.length / 2]) / 2)) : null;

  const adShops = participating.filter((s) => s.adStartDate).map((s) => ({ name: s.name, town: s.town, from: s.adStartDate!, spend: s.adSpend, label: s.adChange?.label ?? 'Not worked out', detail: s.adChange?.detail ?? '', flag: !!s.adChange?.flag }));

  const reasons = new Map<string, number>();
  for (const s of shops) if (s.statusNote && !s.quiet) reasons.set(s.statusNote.label, (reasons.get(s.statusNote.label) || 0) + 1);

  return {
    monthLabel,
    shops: { total: shops.length, live: count('live'), liveQuiet: shops.filter((x) => x.pilotState === 'live' && x.quiet).length, connectedNotLive: count('connected_not_live'), invited: unread.links ? null : count('invited') + count('invite_expired'), notInvited: unread.links ? null : count('not_invited') },
    totals: { lines, shopsCounted: counted.length, shopsCompared: both.length, note, settled: n > 0 && !notWhole, basis, beforeLabel },
    improvement: {
      rising: bands.filter((b) => b === 'Strong rise' || b === 'Rising').length,
      steady: bands.filter((b) => b === 'Steady').length,
      falling: bands.filter((b) => b === 'Falling').length,
      tooEarly: Math.max(0, participating.length - league.ranked.length - lost),
      unread: lost,
      medianActionsChange: median,
    },
    ads: {
      shops: adShops,
      withSpend: adShops.filter((a) => a.spend).length,
      clearRise: adShops.filter((a) => a.label === 'Clear rise').length,
      noClearChange: adShops.filter((a) => a.label === 'No clear change' || a.label === 'Fall').length,
      tooEarlyOrFew: adShops.filter((a) => ['Too early to say', 'Not enough history', 'Too few to say', 'Not worked out'].includes(a.label)).length,
      flagged: adShops.filter((a) => a.flag).length,
    },
    // Tarkett only: no floor, since it sees each shop's rating too (lib/review-snapshot.ts).
    reviews: networkReviews(reviews, now, 1),
    topMovers: league.ranked.slice(0, 5).map((e) => ({ name: e.name, town: e.town, band: e.band, actionsChange: e.actionsChange })),
    notLive: { total: Array.from(reasons.values()).reduce((a, b) => a + b, 0), byReason: Array.from(reasons.entries()).map(([label, n]) => ({ label, count: n })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)) },
  };
}
