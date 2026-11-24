/**
 * Performance during a campaign. Pure: takes stored daily rows, returns figures and words.
 *
 * For a campaign (a named period, optionally limited to regions) this sets each
 * shop's Google figures DURING the campaign against two other periods of the same
 * length: the days just before it, and the same weeks last year (364 days earlier,
 * so weekdays line up). It reports network-wide, by region and per shop.
 *
 * WHAT IT NEVER DOES: claim the campaign caused anything. The words are "during the
 * campaign" and "associated with". Every group says how many shops it rests on, and a
 * group of fewer than CAMPAIGN_MIN_SHOPS carries a caution. A shop counts only when
 * Google has given figures for nearly every day of the periods compared.
 */
import { totalsFor, addDaysIso, lastReportableDate, type MetricRow, type MetricTotals } from './metrics';
import { sameWeeksLastYear, type DayRange } from './year-on-year';

export const CAMPAIGN_MIN_SHOPS = 5;
/** A shop's period counts only with figures for at least this share of its days. */
export const CAMPAIGN_MIN_COVERAGE = 0.9;
/** A percentage is only given on a base at least this big; smaller bases move too easily. */
export const CAMPAIGN_MIN_BASE = 20;

export interface Campaign { id?: string; name: string; regions: string[] | null; startDate: string; endDate: string }
export interface CampaignShop { retailerId: string; name: string; region: string | null; rows: MetricRow[] }

export type Measure = 'calls' | 'directions' | 'websiteClicks' | 'searches';
export const MEASURES: Array<{ key: Measure; label: string }> = [
  { key: 'calls', label: 'Calls from the listing' },
  { key: 'directions', label: 'Direction requests' },
  { key: 'websiteClicks', label: 'Website clicks' },
  { key: 'searches', label: 'Times seen in Google Search' },
];

type Figures = Record<Measure, number>;
const pick = (t: MetricTotals): Figures => ({ calls: t.calls, directions: t.directions, websiteClicks: t.websiteClicks, searches: t.searchViews });
const zero = (): Figures => ({ calls: 0, directions: 0, websiteClicks: 0, searches: 0 });
const add = (a: Figures, b: Figures): Figures => ({ calls: a.calls + b.calls, directions: a.directions + b.directions, websiteClicks: a.websiteClicks + b.websiteClicks, searches: a.searches + b.searches });

export interface Comparison { shops: number; during: Figures; other: Figures; change: Partial<Record<Measure, number | null>> }
export interface GroupResult { label: string; shops: number; caution: boolean; vsBefore: Comparison | null; vsLastYear: Comparison | null; lines: string[] }
export interface CampaignResult {
  campaign: Campaign;
  periods: { during: DayRange; before: DayRange; lastYear: DayRange; days: number; complete: boolean } | null;
  /** Why there is nothing to show yet, in words. */
  note: string | null;
  network: GroupResult | null;
  regions: GroupResult[];
  shops: GroupResult[];
  caveat: string;
}

const CAVEAT = 'These are Google\'s own figures for the shops\' listings during the campaign, set against the same number of days before it and the same weeks last year. A change is associated with the campaign period only: other things change too, such as the season, the weather and what other shops do.';

const days = (r: DayRange) => Math.round((Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / 86_400_000) + 1;

/** The three periods, or null when the campaign has not started or has no reportable day yet. */
export function campaignPeriods(c: Campaign, now: Date = new Date()) {
  const lastDay = lastReportableDate(now);
  if (c.startDate > lastDay) return null;
  const to = c.endDate < lastDay ? c.endDate : lastDay;
  const during = { from: c.startDate, to };
  const n = days(during);
  const before = { from: addDaysIso(c.startDate, -n), to: addDaysIso(c.startDate, -1) };
  return { during, before, lastYear: sameWeeksLastYear(during), days: n, complete: to === c.endDate };
}

function pct(other: number, during: number): number | null {
  return other >= CAMPAIGN_MIN_BASE ? Math.round(((during - other) / other) * 100) : null;
}

function compare(shops: CampaignShop[], during: DayRange, other: DayRange): Comparison | null {
  let n = 0, d = zero(), o = zero();
  const minD = Math.ceil(days(during) * CAMPAIGN_MIN_COVERAGE), minO = Math.ceil(days(other) * CAMPAIGN_MIN_COVERAGE);
  for (const s of shops) {
    const td = totalsFor(s.rows, during.from, during.to), to = totalsFor(s.rows, other.from, other.to);
    if (td.daysWithData < minD || to.daysWithData < minO) continue;
    n++; d = add(d, pick(td)); o = add(o, pick(to));
  }
  if (!n) return null;
  const change: Partial<Record<Measure, number | null>> = {};
  for (const m of MEASURES) change[m.key] = pct(o[m.key], d[m.key]);
  return { shops: n, during: d, other: o, change };
}

const fmt = (n: number) => n.toLocaleString('en-GB');

function lines(c: Comparison | null, against: string): string[] {
  if (!c) return [];
  return MEASURES.map(({ key, label }) => {
    const ch = c.change[key];
    const move = ch === null || ch === undefined ? '' : ch === 0 ? ', no change' : `, ${ch > 0 ? 'up' : 'down'} ${Math.abs(ch)}%`;
    return `${label} during the campaign: ${fmt(c.during[key])}, against ${fmt(c.other[key])} ${against}${move}.`;
  });
}

function group(label: string, shops: CampaignShop[], p: NonNullable<ReturnType<typeof campaignPeriods>>, oneShop = false): GroupResult {
  const vsBefore = compare(shops, p.during, p.before);
  const vsLastYear = compare(shops, p.during, p.lastYear);
  const counted = Math.max(vsBefore?.shops ?? 0, vsLastYear?.shops ?? 0);
  const out = [...lines(vsLastYear, 'in the same weeks last year'), ...lines(vsBefore, `in the ${p.days} days before`)];
  if (!out.length) out.push('Not enough figures from Google yet to compare.');
  const caution = !oneShop && counted < CAMPAIGN_MIN_SHOPS;
  if (caution && counted > 0) out.push(`Based on ${counted} shop${counted === 1 ? '' : 's'} only, so treat this with care: a few shops move a lot on their own.`);
  return { label, shops: counted, caution, vsBefore, vsLastYear, lines: out };
}

export function campaignEffect(c: Campaign, allShops: CampaignShop[], now: Date = new Date()): CampaignResult {
  const shops = c.regions?.length ? allShops.filter((s) => s.region && c.regions!.includes(s.region)) : allShops;
  const p = campaignPeriods(c, now);
  if (!p) return { campaign: c, periods: null, note: 'The campaign has not started yet, or Google has not given figures for its first days. Google\'s figures arrive a few days late.', network: null, regions: [], shops: [], caveat: CAVEAT };
  const byRegion = new Map<string, CampaignShop[]>();
  for (const s of shops) { const r = s.region || 'No region set'; byRegion.set(r, [...(byRegion.get(r) || []), s]); }
  return {
    campaign: c,
    periods: p,
    note: p.complete ? null : `The campaign is still running: these figures cover its first ${p.days} days.`,
    network: group(c.regions?.length ? `${c.regions.join(', ')}` : 'All shops', shops, p),
    regions: Array.from(byRegion.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([r, list]) => group(r, list, p)),
    shops: shops.map((s) => group(s.name, [s], p, true)),
    caveat: CAVEAT,
  };
}

/** The date ranges a caller must load rows for. */
export function campaignRanges(c: Campaign, now: Date = new Date()): DayRange[] {
  const p = campaignPeriods(c, now);
  return p ? [p.lastYear, p.before, p.during] : [];
}
