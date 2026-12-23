/**
 * Zurida's console panel (stage 2 of the Tarkett shop list work). Pure functions:
 *   - when a shop first opened its link
 *   - a one-line summary of what we changed for a shop, from the TYPE of each
 *     change, the field name and the date only
 *   - the campaign headline: recorded spend and calls, never a cost per anything
 *   - calls, directions and website clicks per shop, latest four weeks
 */
import { totalsFor, type MetricRow } from './metrics';
import { leagueWindows } from './league';
import { CAMPAIGN_MIN_BASE, CAMPAIGN_MIN_COVERAGE, type GroupResult } from './campaign-effect';

/** The earliest stored "first opened" time across a shop's invites, or null. */
export function firstOpenedAt(invites: Array<{ opened_at?: string | null }>): string | null {
  return invites.map((i) => i.opened_at).filter((x): x is string => !!x).sort()[0] ?? null;
}

// ── What we changed ──────────────────────────────────────────────────────────

/**
 * The ONLY change_log columns the summary reads. The before and after values
 * are never selected: review replies and post text sit there.
 */
export const CHANGE_SUMMARY_COLUMNS = 'action, target, created_at';

const FIELD_WORDS: Record<string, string> = {
  profile: 'Description', description: 'Description', regularHours: 'Opening hours', specialHours: 'Holiday hours',
  moreHours: 'Extra hours', serviceItems: 'Services', websiteUri: 'Website', phoneNumbers: 'Phone number',
  categories: 'Categories', title: 'Name', storefrontAddress: 'Address', attributes: 'Features', openInfo: 'Opening date',
};
/** The fields one change touched, in plain words: "Holiday hours", "Photo". Never what they say. */
export function changeWords(r: { action: string; target: string | null }): string[] {
  if (r.action === 'add_media') return ['Photo'];
  if (r.action !== 'update_location') return [];
  return Array.from(new Set(String(r.target || '').split(',').map((x) => x.trim().split('.').pop() || '').filter(Boolean).map((f) => FIELD_WORDS[f] || 'Listing details')));
}
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });

/**
 * "Description updated 3 Dec, Opening hours updated 28 Nov, 1 photo, 4 posts, 2 replies", or null when nothing.
 * Listing fields come from applied update_location rows (the latest date per field); photos from add_media;
 * posts and replies are the console's own 30-day counts, so the two never disagree.
 */
export function summariseChanges(rows: Array<{ action: string; target: string | null; created_at: string }>, posts: number | null, replies: number | null): string | null {
  const latest = new Map<string, string>();
  let photos = 0;
  for (const r of rows) {
    if (r.action === 'add_media') { photos++; continue; }
    for (const word of changeWords(r)) {
      if (!latest.has(word) || latest.get(word)! < r.created_at) latest.set(word, r.created_at);
    }
  }
  const parts = Array.from(latest.entries()).sort((a, b) => b[1].localeCompare(a[1])).map(([w, at]) => `${w} updated ${day(at)}`);
  if (photos) parts.push(`${photos} photo${photos === 1 ? '' : 's'}`);
  if (posts) parts.push(`${posts} post${posts === 1 ? '' : 's'}`);
  if (replies) parts.push(`${replies} repl${replies === 1 ? 'y' : 'ies'}`);
  return parts.length ? parts.join(', ') : null;
}

// ── The campaign headline ────────────────────────────────────────────────────

const pounds = (pence: number) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const NOT_CAUSE = 'This shows what happened alongside it, not what caused it.';

/**
 * "£X recorded. Calls during the campaign: N, against M in the same weeks last year. This shows what happened
 * alongside it, not what caused it." The spend is shown as recorded and never divided by anything. The figures
 * come from the existing comparison, so its safeguards hold: only shops with 90% of days present are counted,
 * a base under 20 is called too small, and fewer than five shops carries the caution.
 */
export function campaignHeadline(spendPence: number | null, network: GroupResult | null): string {
  const spend = spendPence === null || spendPence === undefined ? 'No spend recorded.' : `${pounds(spendPence)} recorded.`;
  const ly = network?.vsLastYear;
  if (!ly) return `${spend} Not enough figures from Google yet to set the calls against the same weeks last year. ${NOT_CAUSE}`;
  const n = ly.during.calls.toLocaleString('en-GB'), m = ly.other.calls.toLocaleString('en-GB');
  const small = ly.other.calls < CAMPAIGN_MIN_BASE ? ` Last year's number is under ${CAMPAIGN_MIN_BASE}, too small to compare fairly.` : '';
  const few = network!.caution ? ` Based on ${ly.shops} shop${ly.shops === 1 ? '' : 's'} only, so treat this with care.` : '';
  return `${spend} Calls during the campaign: ${n}, against ${m} in the same weeks last year.${small}${few} ${NOT_CAUSE}`;
}

// ── Calls, directions and website clicks, per shop ───────────────────────────

export interface ShopSplit { calls: number; directions: number; websiteClicks: number; lastYear: { calls: number; directions: number; websiteClicks: number } | null }

/**
 * The latest four weeks of calls, direction requests and website clicks, with the same weeks last year when
 * Google has 90% of those days. Null when the latest four weeks themselves are not 90% complete.
 */
export function shopSplit(rows: MetricRow[], joinedOn: string, now: Date): ShopSplit | null {
  const w = leagueWindows(joinedOn, now);
  const span = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  const recent = totalsFor(rows, w.recentFrom, w.recentTo);
  if (recent.daysWithData < Math.ceil(span(w.recentFrom, w.recentTo) * CAMPAIGN_MIN_COVERAGE)) return null;
  const ly = totalsFor(rows, w.lastYearFrom, w.lastYearTo);
  const lyOk = ly.daysWithData >= Math.ceil(span(w.lastYearFrom, w.lastYearTo) * CAMPAIGN_MIN_COVERAGE);
  return {
    calls: recent.calls, directions: recent.directions, websiteClicks: recent.websiteClicks,
    lastYear: lyOk ? { calls: ly.calls, directions: ly.directions, websiteClicks: ly.websiteClicks } : null,
  };
}
