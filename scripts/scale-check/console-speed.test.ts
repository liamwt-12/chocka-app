/**
 * The Tarkett console must not get slow again. What costs time is the number
 * of database trips taken one after another (the server and the database are
 * an ocean apart), so that is what is counted here, on a made-up estate of 98
 * shops. And being quick must not change a single figure.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { sim, dbProxy, SIM_START, DAY } from './harness';
import { LATENCY } from './sim';
import { seedConsole } from './console-seed';
import { loadConsoleData, CONSOLE_READS_AT_ONCE } from '@/lib/console-data';
import { loadMonthByMonth, sumOver } from '@/lib/console-figures';
import { leagueWindows } from '@/lib/league';
import { totalsFor, previousMonth, addDaysIso } from '@/lib/metrics';

const now = new Date(SIM_START);
async function timed(db: any = dbProxy) {
  sim.count.calls.db = 0;
  const t0 = sim.clock.now;
  const data = await loadConsoleData(db, 'tenant-stellar', now);
  return { data, trips: Math.round((sim.clock.now - t0) / LATENCY.db), reads: sim.count.calls.db };
}

describe('the console loads quickly', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('two connected shops, 98 listed: three trips one after another, no more', async () => {
    await seedConsole(2);
    expect((await timed()).trips).toBeLessThanOrEqual(3);
  });

  it('all 98 connected: at most twelve trips, and at most four reads a shop', async () => {
    await seedConsole(98);
    const { data, trips, reads } = await timed();
    expect(data.shops.filter((s) => s.participating)).toHaveLength(98);
    expect(trips).toBeLessThanOrEqual(12);
    expect(reads).toBeLessThanOrEqual(98 * 4 + 20);
  }, 60_000);

  it('up to eighteen months and the year before for all 98: three trips, four questions about the history, and no day fetched', async () => {
    await seedConsole(98);
    sim.count.calls.db = 0; sim.count.dbByTable = {}; const t0 = sim.clock.now; let carried = 0;
    const db = { from: dbProxy.from, rpc: async (_: string, { p_periods }: any) => {
      sim.count.calls.db++; await sim.clock.wait(LATENCY.db);
      const by = new Map<string, any>(), data = p_periods.map(([id, from, to]: string[]) => { if (!by.has(id)) by.set(id, sumOver(sim.tables.daily_metrics.filter((r) => r.profile_id === id))); const s = by.get(id)(from, to); return [s.days, s.views, s.calls, s.directions, s.websiteClicks]; });
      carried += JSON.stringify(data).length; return { data, error: null };
    } };
    const m = await loadMonthByMonth(db as any, 'tenant-stellar', now);
    expect(m.connected).toBe(98); expect(Object.keys(m.each)).toHaveLength(98);
    expect(sim.count.calls.db).toBe(2 + 4); expect(sim.count.dbByTable.daily_metrics).toBeUndefined();
    expect(Math.round((sim.clock.now - t0) / LATENCY.db)).toBe(3);
    expect(carried).toBeLessThan(150_000);
  }, 60_000);

  it('never asks more than the limit at once', async () => {
    await seedConsole(98);
    let open = 0, most = 0;
    const counting = { from: (t: string) => {
      const wrap = (q: any): any => new Proxy(q, { get: (target, p) => {
        if (p === 'then') return (ok: any, bad: any) => { open++; most = Math.max(most, open); return target.then((v: any) => { open--; return v; }).then(ok, bad); };
        return (...a: any[]) => wrap(target[p](...a));
      } });
      return wrap(dbProxy.from(t));
    } };
    await timed(counting);
    expect(most).toBeGreaterThan(20);
    // The three count questions sit beside the per-shop figures.
    expect(most).toBeLessThanOrEqual(CONSOLE_READS_AT_ONCE + 3);
  }, 60_000);

  it('every figure is the plain sum of the stored days, though they are read together', async () => {
    await seedConsole(20);
    const { data } = await timed();
    const month = previousMonth(now);
    let calls = 0, checked = 0, gaps = 0;
    data.shops.filter((s) => s.participating).forEach((s) => {
      const p = sim.tables.profiles.find((x) => x.user_id === sim.tables.retailers.find((r) => r.id === s.retailerId).user_id);
      const rows = sim.tables.daily_metrics.filter((r) => r.profile_id === p.id);
      const w = leagueWindows(s.joinedOn!, now);
      const recent = totalsFor(rows, w.recentFrom, w.recentTo), ly = totalsFor(rows, w.lastYearFrom, w.lastYearTo);
      if (s.split) {
        checked++;
        expect(s.split).toMatchObject({ calls: recent.calls, directions: recent.directions, websiteClicks: recent.websiteClicks });
        if (s.split.lastYear) expect(s.split.lastYear).toEqual({ calls: ly.calls, directions: ly.directions, websiteClicks: ly.websiteClicks });
      }
      // Only shops with every day of the month are in its total.
      const m = totalsFor(rows, month.from, month.to);
      if (m.daysWithData === Number(month.to.slice(8))) calls += m.calls; else gaps++;
      expect(s.postsLast30).toBe(sim.tables.scheduled_posts.filter((x) => x.profile_id === p.id && x.published_at >= new Date(SIM_START - 30 * 86_400_000).toISOString()).length);
    });
    expect(checked).toBeGreaterThan(10);
    const line = data.summary.totals.lines.find((l) => /call/i.test(l.label))!;
    expect(line.thisMonth).toBe(calls); expect(gaps).toBeGreaterThan(0);
  }, 60_000);

  it('one shop whose figures cannot be read leaves only that shop blank', async () => {
    await seedConsole(3);
    const broken = { from: (t: string) => {
      const q: any = dbProxy.from(t); const eq = q.eq.bind(q);
      if (t === 'daily_metrics') q.eq = (c: string, v: any) => { eq(c, v); if (v === 'profile-1') q.then = (ok: any) => ok({ data: null, error: { message: 'timeout' } }); return q; };
      return q;
    } };
    const { data } = await timed(broken);
    const [a, b] = data.shops;
    expect(a.improvement).toMatch(/could not be read/);
    expect(a.split).toBeNull();
    expect(b.improvement).not.toMatch(/could not be read/);
    expect(b.split).not.toBeNull();
  });

  it('ads: the weeks the comparison needs are read, for the shop with ads and for the shops without', async () => {
    await seedConsole(5, 5);
    const t = sim.tables;
    // Two shops with ads on different dates, three without. Neither date falls in the weeks the league or the monthly summary read.
    const JUNE = '2026-06-01', JULY = '2026-07-13';
    t.retailers.forEach((r, i) => { r.ad_start_date = [JUNE, JULY, null, null, null][i]; r.ad_spend_pence = i < 2 ? 25_000 : null; });
    t.profiles.forEach((p) => { p.created_at = new Date(SIM_START - 40 * DAY).toISOString(); });
    const within = (date: string, from: string) => date >= from && date <= addDaysIso(from, 27);
    // Ten of everything a day, always, except in the four weeks after each date.
    const perDay = (i: number, date: string) => within(date, JUNE) ? [15, 10, 11, 11, 11][i] : within(date, JULY) ? [10, 12, 9, 9, 9][i] : 10;
    t.daily_metrics = t.profiles.flatMap((p, i) => Array.from({ length: 560 }, (_, d) => addDaysIso('2026-11-17', -d)).flatMap((date) =>
      ['CALL_CLICKS', 'WEBSITE_CLICKS', 'BUSINESS_DIRECTION_REQUESTS'].map((metric) => ({ profile_id: p.id, date, metric, value: perDay(i, date) }))));
    const { data } = await timed();
    const [june, july, none] = data.shops.map((s) => s.adChange);
    expect(june).toMatchObject({ label: 'Clear rise', flag: false });
    expect(june!.detail).toMatch(/Customer actions \+50% .*same.* last year\. Shops with no ads changed by \+10%/);
    expect(july).toMatchObject({ label: 'Clear rise', flag: false });
    expect(july!.detail).toMatch(/Customer actions \+20% .*same.* last year\. Shops with no ads changed by -10%/);
    expect(none).toBeNull();
  }, 60_000);

  it('counts past the first 1,000 rows the database will give in one answer', async () => {
    await seedConsole(2, 2);
    sim.tables.scheduled_posts = Array.from({ length: 2_300 }, (_, k) => ({ id: `po-${String(k).padStart(5, '0')}`, profile_id: k < 1_250 ? 'profile-1' : 'profile-2', status: 'published', published_at: new Date(SIM_START - DAY).toISOString() }));
    const { data } = await timed();
    expect(data.shops.map((s) => s.postsLast30)).toEqual([1_250, 1_050]);
  });

  it('counts for every shop when there are more than a hundred, asking about a hundred at a time', async () => {
    await seedConsole(130, 130);
    sim.tables.daily_metrics = [];
    sim.tables.scheduled_posts = sim.tables.profiles.map((p, i) => ({ id: `po-${i}`, profile_id: p.id, status: 'published', published_at: new Date(SIM_START - DAY).toISOString() }));
    const asked: number[] = [];
    const watching = { from: (t: string) => {
      const q: any = dbProxy.from(t); const real = q.in.bind(q);
      if (t === 'scheduled_posts') q.in = (c: string, ids: string[]) => { asked.push(ids.length); return real(c, ids); };
      return q;
    } };
    const { data } = await timed(watching);
    expect(data.shops).toHaveLength(130);
    expect(data.shops.filter((s) => s.postsLast30 !== 1).map((s) => s.name)).toEqual([]);
    // Three questions about posts: those that went up, those a shop has approved, and those waiting.
    expect(asked.sort((a, b) => a - b)).toEqual([30, 30, 30, 100, 100, 100]);
  }, 60_000);

  it('sums up only a shop\'s latest 200 changes', async () => {
    await seedConsole(1, 1);
    sim.tables.scheduled_posts = [];
    // 230 changes: the 30 oldest are opening hours, the 200 newest are photos. The ids run oldest first.
    sim.tables.change_log = Array.from({ length: 230 }, (_, k) => ({
      id: `ch-${String(k).padStart(4, '0')}`, profile_id: 'profile-1', status: 'applied', source: 'fix', reverted_at: null,
      action: k < 30 ? 'update_location' : 'add_media', target: k < 30 ? 'regularHours' : null, created_at: new Date(SIM_START - (240 - k) * 3_600_000).toISOString(),
    }));
    const { data } = await timed();
    expect(data.shops[0].changes).toBe('200 photos');
  });
});
