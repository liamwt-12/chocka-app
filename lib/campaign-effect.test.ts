import { describe, it, expect } from 'vitest';
import { campaignEffect, campaignPeriods, CAMPAIGN_MIN_SHOPS } from './campaign-effect';
import { addDaysIso, type MetricRow } from './metrics';

const NOW = new Date('2026-11-24T12:00:00Z');
// Daily rows for one shop from `from` for `n` days; `up` doubles the figures from that date.
function rows(from: string, n: number, up: string | null = null): MetricRow[] {
  const out: MetricRow[] = [];
  for (let i = 0; i < n; i++) {
    const date = addDaysIso(from, i); const k = up && date >= up ? 2 : 1;
    out.push({ date, metric: 'CALL_CLICKS', value: 2 * k }, { date, metric: 'BUSINESS_DIRECTION_REQUESTS', value: 1 * k }, { date, metric: 'WEBSITE_CLICKS', value: 3 * k }, { date, metric: 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', value: 10 * k }, { date, metric: 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', value: 10 * k });
  }
  return out;
}
const C = { name: 'Autumn LVT', regions: null, startDate: '2026-10-01', endDate: '2026-10-28' };
const shop = (i: number, region: string, up: string | null) => ({ retailerId: `r${i}`, name: `Shop ${i}`, region, rows: rows('2025-09-01', 450, up) });

describe('a campaign set against the days before and the same weeks last year', () => {
  it('uses three periods of the same length, last year shifted 364 days so weekdays line up', () => {
    const p = campaignPeriods(C, NOW)!;
    expect(p.days).toBe(28);
    expect(p.before).toEqual({ from: '2026-09-03', to: '2026-09-30' });
    expect(p.lastYear).toEqual({ from: '2025-10-02', to: '2025-10-29' });
    expect(p.complete).toBe(true);
  });
  it('reports network, region and shop figures, and the change, in "during" words with the shop count', () => {
    const shops = [1, 2, 3, 4, 5, 6].map((i) => shop(i, i <= 3 ? 'North' : 'South', '2026-10-01'));
    const r = campaignEffect(C, shops, NOW);
    expect(r.network!.shops).toBe(6);
    expect(r.network!.caution).toBe(false);
    expect(r.network!.vsBefore!.during.calls).toBe(6 * 28 * 4);
    expect(r.network!.vsBefore!.change.calls).toBe(100);
    expect(r.network!.vsLastYear!.change.searches).toBe(100);
    expect(r.regions.map((g) => [g.label, g.shops, g.caution])).toEqual([['North', 3, true], ['South', 3, true]]);
    expect(r.shops).toHaveLength(6);
    const words = [r.caveat, ...r.network!.lines, ...r.regions.flatMap((g) => g.lines)].join(' ');
    expect(words).toMatch(/during the campaign/);
    expect(words).toMatch(/associated with/);
    expect(words).not.toMatch(/caus|because of the campaign|thanks to|led to|drove|\bfree\b|—/i);
    expect(r.regions[0].lines.join(' ')).toMatch(/Based on 3 shops only, so treat this with care/);
  });
  it('limits to the campaign regions, and gives no percentage on a small base', () => {
    const shops = [shop(1, 'North', null), shop(2, 'South', null)];
    const r = campaignEffect({ ...C, regions: ['North'] }, shops, NOW);
    expect(r.shops.map((s) => s.label)).toEqual(['Shop 1']);
    expect(r.network!.vsBefore!.change.directions).toBe(0);
    const tiny = campaignEffect({ ...C, startDate: '2026-11-01', endDate: '2026-11-05' }, shops, NOW);
    expect(tiny.network!.vsBefore!.change.directions).toBeNull();
    expect(CAMPAIGN_MIN_SHOPS).toBe(5);
  });
  it('leaves out a shop without figures for nearly every day, and says so when nothing is left', () => {
    const r = campaignEffect(C, [{ retailerId: 'x', name: 'New shop', region: null, rows: rows('2026-10-01', 28) }], NOW);
    expect(r.network!.vsLastYear).toBeNull();
    expect(r.network!.vsBefore).toBeNull();
    expect(r.network!.lines[0]).toMatch(/Not enough figures/);
  });
  it('says plainly when the campaign has not started, or is still running', () => {
    expect(campaignEffect({ ...C, startDate: '2026-12-01', endDate: '2026-12-31' }, [], NOW).note).toMatch(/not started/);
    expect(campaignEffect({ ...C, startDate: '2026-11-01', endDate: '2026-12-31' }, [], NOW).note).toMatch(/still running/);
  });
});
