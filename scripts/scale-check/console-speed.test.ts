/**
 * The Tarkett console must not get slow again. What costs time is the number
 * of database trips taken one after another (the server and the database are
 * an ocean apart), so that is what is counted here, on a made-up estate of 98
 * shops. And being quick must not change a single figure.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { sim, dbProxy, SIM_START } from './harness';
import { LATENCY } from './sim';
import { seedConsole } from './console-seed';
import { loadConsoleData, CONSOLE_READS_AT_ONCE } from '@/lib/console-data';
import { leagueWindows } from '@/lib/league';
import { totalsFor, previousMonth } from '@/lib/metrics';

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
    let calls = 0, checked = 0;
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
      calls += totalsFor(rows, month.from, month.to).calls;
      expect(s.postsLast30).toBe(sim.tables.scheduled_posts.filter((x) => x.profile_id === p.id && x.published_at >= new Date(SIM_START - 30 * 86_400_000).toISOString()).length);
    });
    expect(checked).toBeGreaterThan(10);
    const line = data.summary.totals.lines.find((l) => /call/i.test(l.label))!;
    expect(line.thisMonth).toBe(calls);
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
});
