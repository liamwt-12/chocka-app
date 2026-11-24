import { describe, it, expect } from 'vitest';
import { parseKeywordPage, keywordMonthsToFetch, fetchKeywordMonth, monthsBetween, searchKeywordsEnabled } from './search-keywords';

describe('monthly search terms', () => {
  it('reads a count or a threshold, never both, as Google documents it', () => {
    const rows = parseKeywordPage({ searchKeywordsCounts: [
      { searchKeyword: 'Carpet Shop Near Me', insightsValue: { value: '40' } },
      { searchKeyword: 'tarkett lvt', insightsValue: { threshold: '15' } },
      { searchKeyword: '', insightsValue: { value: '3' } },
      { searchKeyword: 'odd', insightsValue: {} },
    ] }, '2026-10-01');
    expect(rows).toEqual([
      { month: '2026-10-01', keyword: 'carpet shop near me', value: 40, threshold: null },
      { month: '2026-10-01', keyword: 'tarkett lvt', value: null, threshold: 15 },
    ]);
  });
  it('asks only for complete months after the newest stored, back at most 18', () => {
    const now = new Date('2026-11-24T00:00:00Z');
    const all = keywordMonthsToFetch(null, now);
    expect(all).toHaveLength(18);
    expect(all[0]).toBe('2025-05-01');
    expect(all[all.length - 1]).toBe('2026-10-01');
    expect(keywordMonthsToFetch('2026-09-01', now)).toEqual(['2026-10-01']);
    expect(keywordMonthsToFetch('2026-10-01', now)).toEqual([]);
    expect(monthsBetween('2025-11-01', '2026-02-01')).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01']);
  });
  it('follows nextPageToken, asks for 100 a page and one month at a time, and throws on an error', async () => {
    const urls: string[] = [];
    const fetcher = async (url: string) => {
      urls.push(url);
      const two = url.includes('pageToken=p2');
      return new Response(JSON.stringify({ searchKeywordsCounts: [{ searchKeyword: two ? 'b' : 'a', insightsValue: { value: '9' } }], ...(two ? {} : { nextPageToken: 'p2' }) }), { status: 200 });
    };
    const rows = await fetchKeywordMonth(fetcher as any, 'tok', 'locations/1', '2026-10-01');
    expect(rows.map((r) => r.keyword)).toEqual(['a', 'b']);
    expect(urls[0]).toContain('/v1/locations/1/searchkeywords/impressions/monthly?monthlyRange.startMonth.year=2026&monthlyRange.startMonth.month=10&monthlyRange.endMonth.year=2026&monthlyRange.endMonth.month=10&pageSize=100');
    await expect(fetchKeywordMonth((async () => new Response('no', { status: 403 })) as any, 'tok', 'locations/1', '2026-10-01')).rejects.toThrow(/403/);
  });
  it('is off unless SEARCH_KEYWORDS=on', () => {
    expect(searchKeywordsEnabled({})).toBe(false);
    expect(searchKeywordsEnabled({ SEARCH_KEYWORDS: 'on' })).toBe(true);
  });
});
