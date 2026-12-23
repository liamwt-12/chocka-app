import { describe, it, expect } from 'vitest';
import { monthFigures, monthlySeries, networkMonth, pctChange, lastMonthsOf, shiftMonth, MIN_VIEWS_FOR_RATIO } from './monthly-figures';
import { DAILY_METRICS, type MetricRow } from './metrics';

const now = new Date('2026-12-20T12:00:00Z'); // last reportable day is 15 Dec
/** A month of figures: every day of the month, `per` of each metric per day (split as given). */
function month(m: string, per: Partial<Record<string, number>>, days?: number): MetricRow[] {
  const n = days ?? new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
  const rows: MetricRow[] = [];
  for (let d = 1; d <= n; d++) for (const [metric, value] of Object.entries(per)) rows.push({ date: `${m}-${String(d).padStart(2, '0')}`, metric, value: value! });
  return rows;
}
const busy = { BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 20, BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 5, BUSINESS_IMPRESSIONS_MOBILE_MAPS: 10, BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 5, CALL_CLICKS: 1, BUSINESS_DIRECTION_REQUESTS: 1, WEBSITE_CLICKS: 2 };

describe('a shop\'s figures for one month', () => {
  it('adds up Search and Maps (mobile and desktop), actions, the per-100 ratio and the Search share', () => {
    const f = monthFigures(month('2026-11', busy), '2026-11', now);
    expect(f.search).toEqual({ mobile: 600, desktop: 150, total: 750 });
    expect(f.maps).toEqual({ mobile: 300, desktop: 150, total: 450 });
    expect(f.views).toBe(1200);
    expect([f.calls, f.directions, f.websiteClicks, f.actions]).toEqual([30, 30, 60, 120]);
    expect(f.actionsPer100Views).toBe(10);
    expect(f.searchSharePct).toBe(63);
    expect(f.complete).toBe(true); expect(f.label).toBe('November 2026');
  });
  it('a month still inside Google\'s lag, or with too few days, is not complete', () => {
    expect(monthFigures(month('2026-12', busy, 15), '2026-12', now).complete).toBe(false);
    expect(monthFigures(month('2026-10', busy, 12), '2026-10', now).complete).toBe(false);
  });
  it('no ratio from a handful of views, no share from none', () => {
    const f = monthFigures(month('2026-11', { BUSINESS_IMPRESSIONS_MOBILE_MAPS: 1, CALL_CLICKS: 1 }), '2026-11', now);
    expect(f.views).toBeLessThan(MIN_VIEWS_FOR_RATIO); expect(f.actionsPer100Views).toBeNull();
    expect(monthFigures([], '2026-11', now).searchSharePct).toBeNull();
  });
  it('ignores the deprecated conversations figure, which is no longer asked for', () => {
    expect(DAILY_METRICS as readonly string[]).not.toContain('BUSINESS_CONVERSATIONS');
    const f = monthFigures(month('2026-11', { ...busy, BUSINESS_CONVERSATIONS: 50 }), '2026-11', now);
    expect(f.actions).toBe(120);
  });
});

describe('month on month and year on year', () => {
  const rows = [...month('2025-11', { ...busy, CALL_CLICKS: 2 }), ...month('2026-10', busy), ...month('2026-11', { ...busy, CALL_CLICKS: 3 }), ...month('2026-12', busy, 15)];
  it('compares each month with the one before and the same month last year', () => {
    const [nov] = monthlySeries(rows, ['2026-11'], now);
    expect(nov.vsLastMonth.calls).toBe(190);   // 90 (30 days x 3) against 31 (October has 31 days)
    expect(nov.vsLastYear.calls).toBe(50);     // 90 against 60
    expect(nov.vsLastYear.views).toBe(0);
    expect(nov.sameMonthLastYear?.month).toBe('2025-11');
  });
  it('never compares with an incomplete month, or from zero', () => {
    const [dec] = monthlySeries(rows, ['2026-12'], now);
    expect(dec.vsLastMonth.calls).toBeNull();  // December is not complete yet
    const [oct] = monthlySeries(rows, ['2026-10'], now);
    expect(oct.vsLastYear.calls).toBeNull();   // no October 2025 at all
    expect(oct.sameMonthLastYear).toBeNull();
    expect(pctChange(oct.figures, { ...oct.figures, calls: 0 }, 'calls')).toBeNull();
  });
  it('month helpers', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12'); expect(shiftMonth('2025-11', 12)).toBe('2026-11');
    expect(lastMonthsOf(3, now)).toEqual(['2026-10', '2026-11', '2026-12']);
  });
});

describe('network totals', () => {
  const f = monthFigures(month('2026-11', busy), '2026-11', now);
  const thin = monthFigures(month('2026-11', busy, 10), '2026-11', now);
  it('add up complete months only, from one shop up, and none is null', () => {
    expect(networkMonth([])).toBeNull();
    expect(networkMonth([thin])).toBeNull();
    expect(networkMonth([f, thin])).toMatchObject({ shops: 1, totals: { calls: f.calls } });
    const n = networkMonth([f, f, f, thin])!;
    expect(n.shops).toBe(3); expect(n.totals.views).toBe(3600); expect(n.totals.calls).toBe(90);
    expect(n.totals.actionsPer100Views).toBe(10); expect(n.totals.searchSharePct).toBe(63);
  });
});
