import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { firstOpenedAt, summariseChanges, campaignHeadline, shopSplit, CHANGE_SUMMARY_COLUMNS, NOT_CAUSE } from './estate-console';
import { campaignEffect, type CampaignShop } from './campaign-effect';
import { leagueWindows } from './league';
import { addDaysIso } from './metrics';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('last link activity', () => {
  it('is the earliest first-opened time stored on any of the shop\'s invites', () => {
    expect(firstOpenedAt([{ opened_at: null }, { opened_at: '2026-12-20T10:00:00Z' }, { opened_at: '2026-12-18T09:00:00Z' }])).toBe('2026-12-18T09:00:00Z');
    expect(firstOpenedAt([])).toBeNull();
  });
});

describe('what we changed, per shop', () => {
  it('reads the type, field and date only: never before_value or after_value', () => {
    expect(CHANGE_SUMMARY_COLUMNS).toBe('action, target, created_at');
    const data = src('lib/console-data.ts');
    const at = data.indexOf("from('change_log')");
    expect(at).toBeGreaterThan(0);
    expect(data.slice(at, at + 120)).toMatch(/\.select\(`profile_id, \$\{CHANGE_SUMMARY_COLUMNS\}`\)/);
    // No other change_log read anywhere in the console's code.
    for (const f of ['lib/console-data.ts', 'lib/estate-console.ts', 'app/console/console-client.tsx', 'lib/campaign-data.ts']) expect(src(f)).not.toMatch(/before_value|after_value/);
  });
  it('"Description updated 3 Dec, 4 posts, 2 replies"', () => {
    expect(summariseChanges([{ action: 'update_location', target: 'profile', created_at: '2026-12-03T10:00:00Z' }], 4, 2)).toBe('Description updated 3 Dec, 4 posts, 2 replies');
  });
  it('latest date per field, newest first; combined masks split; photos counted; nothing is null', () => {
    const rows = [
      { action: 'update_location', target: 'regularHours', created_at: '2026-11-28T10:00:00Z' },
      { action: 'update_location', target: 'profile,serviceItems', created_at: '2026-12-01T10:00:00Z' },
      { action: 'update_location', target: 'regularHours', created_at: '2026-11-20T10:00:00Z' },
      { action: 'add_media', target: null, created_at: '2026-12-02T10:00:00Z' },
      { action: 'reply_review', target: 'accounts/1/locations/2/reviews/3', created_at: '2026-12-02T10:00:00Z' },
      { action: 'update_location', target: 'somethingNew', created_at: '2026-11-01T10:00:00Z' },
    ];
    expect(summariseChanges(rows, 1, 0)).toBe('Description updated 1 Dec, Services updated 1 Dec, Opening hours updated 28 Nov, Listing details updated 1 Nov, 1 photo, 1 post');
    expect(summariseChanges([], 0, null)).toBeNull();
  });
});

describe('the campaign headline', () => {
  const NOW = new Date('2026-12-14T12:00:00Z');
  const camp = { name: 'Winter', regions: null, startDate: '2026-11-01', endDate: '2026-11-21' };
  // n shops, each with `calls` calls a day during the campaign and `lyCalls` in the same weeks last year, every day present.
  const shops = (n: number, calls: number, lyCalls: number, gapDays = 0): CampaignShop[] => Array.from({ length: n }, (_, i) => {
    const rows: any[] = [];
    for (let d = 0; d < 21; d++) {
      if (d < gapDays) continue;
      rows.push({ date: addDaysIso('2026-11-01', d), metric: 'CALL_CLICKS', value: calls });
      rows.push({ date: addDaysIso('2025-11-02', d), metric: 'CALL_CLICKS', value: lyCalls });
      rows.push({ date: addDaysIso('2026-10-11', d), metric: 'CALL_CLICKS', value: lyCalls });
    }
    return { retailerId: `s${i}`, name: `Shop ${i}`, region: null, rows };
  });
  it('shows the recorded spend and the calls, with the plain caveat', () => {
    const r = campaignEffect(camp, shops(6, 2, 1), NOW);
    const h = campaignHeadline(150000, r.network);
    expect(h).toMatch(/^£1,500 recorded\. Calls during the campaign: \d[\d,]*, against \d[\d,]* in the same weeks last year\. This shows what happened alongside it, not what caused it\.$/);
    expect(h.endsWith(NOT_CAUSE)).toBe(true);
  });
  it('never divides the spend by anything', () => {
    const r = campaignEffect(camp, shops(6, 2, 1), NOW);
    for (const spend of [150000, 99, 0]) {
      const h = campaignHeadline(spend, r.network);
      expect(h).not.toMatch(/per (call|click|shop|day|direction)|each call|cost/i);
      expect((h.match(/£[\d,.]+/g) || [])).toHaveLength(1);
    }
    expect(src('lib/estate-console.ts')).not.toMatch(/spendPence\s*\/\s*(?!100\b)/);
  });
  it('keeps the safeguards: under five shops carries the caution, a base under 20 is called too small, and shops under 90% of days are left out', () => {
    const few = campaignHeadline(5000, campaignEffect(camp, shops(3, 2, 1), NOW).network);
    expect(few).toMatch(/Based on 3 shops only, so treat this with care\./);
    const small = campaignHeadline(5000, campaignEffect(camp, shops(1, 0, 0), NOW).network);
    expect(small).toMatch(/too small to compare fairly/);
    const gappy = campaignHeadline(5000, campaignEffect(camp, shops(6, 2, 1, 5), NOW).network);
    expect(gappy).toMatch(/Not enough figures from Google yet/);
    expect(campaignHeadline(null, null)).toMatch(/^No spend recorded\. Not enough figures/);
  });
  it('is built on the server and shown above the campaign figures', () => {
    expect(src('lib/campaign-data.ts')).toMatch(/headline: campaignHeadline\(row\.spend_pence, result\.network\)/);
    expect(src('app/console/console-client.tsx')).toMatch(/\{headline && <p className="sl-p sl-strong">\{headline\}<\/p>\}/);
  });
});

describe('calls, directions and website clicks per shop', () => {
  const NOW = new Date('2026-12-14T12:00:00Z');
  const w = leagueWindows('2026-10-01', NOW);
  const rowsFor = (from: string, n: number, per: number) => Array.from({ length: n }, (_, d) => ['CALL_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', 'WEBSITE_CLICKS'].map((metric) => ({ date: addDaysIso(from, d), metric, value: per }))).flat();
  it('latest four weeks, with last year when Google has 90% of its days', () => {
    const s = shopSplit([...rowsFor(w.recentFrom, 28, 1), ...rowsFor(w.lastYearFrom, 28, 2)] as any, '2026-10-01', NOW);
    expect(s).toEqual({ calls: 28, directions: 28, websiteClicks: 28, lastYear: { calls: 56, directions: 56, websiteClicks: 56 } });
    expect(shopSplit([...rowsFor(w.recentFrom, 28, 1), ...rowsFor(w.lastYearFrom, 10, 2)] as any, '2026-10-01', NOW)?.lastYear).toBeNull();
  });
  it('nothing when the latest four weeks are not 90% complete', () => {
    expect(shopSplit(rowsFor(w.recentFrom, 20, 1) as any, '2026-10-01', NOW)).toBeNull();
  });
});

describe('the console page', () => {
  it('has a rep filter and the new columns', () => {
    const page = src('app/console/console-client.tsx');
    expect(page).toMatch(/\.filter\(\(s: any\) => !repFilter \|\| \(s\.rep \|\| 'No rep'\) === repFilter\)/);
    for (const col of ['Link first opened', 'Calls, 4 weeks', 'Directions, 4 weeks', 'Website clicks, 4 weeks', 'What we changed, 30 days']) expect(page).toContain(col);
  });
});
