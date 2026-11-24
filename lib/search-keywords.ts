/**
 * What people searched for before they saw a shop's listing, by month.
 *
 * Google: GET https://businessprofileperformance.googleapis.com/v1/{location}/searchkeywords/impressions/monthly
 * with monthlyRange.startMonth/endMonth (year and month only), pageSize (at most 100)
 * and pageToken. Each result is { searchKeyword, insightsValue: { value } | { threshold } }:
 * either a count of unique users, or, for a low-volume term, only the threshold it
 * falls below. Both arrive as strings. Scope: business.manage.
 *
 * Built against Google's documented shape with fakes only: it has NOT been run
 * against a real listing. How many months back Google keeps is not documented; we
 * ask for up to 18 and keep what comes back.
 *
 * OFF unless SEARCH_KEYWORDS=on.
 */

export interface KeywordRow { month: string; keyword: string; value: number | null; threshold: number | null }

export const KEYWORD_HISTORY_MONTHS = 18;
export const KEYWORD_PAGE_SIZE = 100;
/** A safety stop: no listing should need more pages than this for one range. */
export const KEYWORD_MAX_PAGES = 50;

export function searchKeywordsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.SEARCH_KEYWORDS || '').trim().toLowerCase() === 'on';
}

const num = (s: unknown): number | null => { const n = typeof s === 'string' || typeof s === 'number' ? parseInt(String(s), 10) : NaN; return Number.isFinite(n) && n >= 0 ? n : null; };

/** One page of the documented response, for one month. */
export function parseKeywordPage(body: any, month: string): KeywordRow[] {
  const out: KeywordRow[] = [];
  for (const c of Array.isArray(body?.searchKeywordsCounts) ? body.searchKeywordsCounts : []) {
    const keyword = typeof c?.searchKeyword === 'string' ? c.searchKeyword.trim().toLowerCase().slice(0, 200) : '';
    if (!keyword) continue;
    const value = num(c?.insightsValue?.value);
    const threshold = value === null ? num(c?.insightsValue?.threshold) : null;
    if (value === null && threshold === null) continue;
    out.push({ month, keyword, value, threshold });
  }
  return out;
}

/** 'YYYY-MM-01' for each month from `from` to `to` inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

/** Which complete months to fetch: everything after the newest stored, back at most 18 months, up to last month. */
export function keywordMonthsToFetch(newestStored: string | null, now: Date = new Date()): string[] {
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const lastKey = last.toISOString().slice(0, 10);
  const earliest = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (KEYWORD_HISTORY_MONTHS - 1), 1)).toISOString().slice(0, 10);
  const all = monthsBetween(earliest, lastKey);
  return newestStored ? all.filter((m) => m > newestStored) : all;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Fetch one month, every page. Throws on an HTTP error, so nothing partial is stored. */
export async function fetchKeywordMonth(fetcher: Fetcher, accessToken: string, locationName: string, month: string): Promise<KeywordRow[]> {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const range = `monthlyRange.startMonth.year=${y}&monthlyRange.startMonth.month=${m}&monthlyRange.endMonth.year=${y}&monthlyRange.endMonth.month=${m}`;
  const rows: KeywordRow[] = [];
  let token = '';
  for (let page = 0; page < KEYWORD_MAX_PAGES; page++) {
    const url = `https://businessprofileperformance.googleapis.com/v1/${locationName}/searchkeywords/impressions/monthly?${range}&pageSize=${KEYWORD_PAGE_SIZE}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const res = await fetcher(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`search keywords ${res.status} ${(await res.text()).slice(0, 200)}`);
    const body = await res.json();
    rows.push(...parseKeywordPage(body, month));
    token = typeof body?.nextPageToken === 'string' ? body.nextPageToken : '';
    if (!token) break;
  }
  return rows;
}

export interface KeywordDb { from(table: string): any }

/** Fetch and store the missing months for one shop. Returns how many months and rows were stored. */
export async function syncSearchKeywords(db: KeywordDb, profile: { id: string; tenant_id: string; google_location_name: string }, accessToken: string, fetcher: Fetcher, now: Date = new Date()): Promise<{ months: number; rows: number }> {
  const { data: newest } = await db.from('search_keywords_monthly').select('month').eq('profile_id', profile.id).order('month', { ascending: false }).limit(1);
  const months = keywordMonthsToFetch(newest?.[0]?.month ?? null, now);
  let stored = 0, done = 0;
  for (const month of months) {
    const rows = await fetchKeywordMonth(fetcher, accessToken, profile.google_location_name, month);
    if (rows.length) {
      const { error } = await db.from('search_keywords_monthly').upsert(rows.map((r) => ({ profile_id: profile.id, tenant_id: profile.tenant_id, ...r, fetched_at: now.toISOString() })), { onConflict: 'profile_id,month,keyword' });
      if (error) throw new Error(`could not store search keywords: ${error.message}`);
      stored += rows.length;
    }
    done++;
  }
  return { months: done, rows: stored };
}
