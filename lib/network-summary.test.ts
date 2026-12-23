import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildNetworkSummary, MIN_SHOPS_FOR_TOTALS } from './network-summary';

const NOV = { label: 'November 2026', days: 30, daysBefore: 31, complete: true };

const T = (o: any = {}) => ({ searchViews: 0, mapsViews: 0, views: 0, calls: 0, websiteClicks: 0, directions: 0, messagingClicks: 0, bookings: 0, daysWithData: 30, ...o });
const shop = (id: string, o: any = {}) => ({ retailerId: id, name: `Shop ${id}`, town: 'Town', pilotState: 'live', statusNote: null, connection: null, participating: true, joinedOn: '2026-09-01', scoreAtActivation: 40, postsLast30: 0, repliesLast30: 0, actionsChange: null, viewsChange: null, improvement: null, adStartDate: null, adSpend: null, adChange: null, ...o }) as any;
const entry = (id: string, band: string, change: number, rank = 1) => ({ rank, retailerId: id, name: `Shop ${id}`, town: 'Town', actionsChange: change, viewsChange: null, band }) as any;

describe('the monthly network summary', () => {
  it('counts shops by state', () => {
    const s = buildNetworkSummary([shop('a'), shop('b', { pilotState: 'connected_not_live', statusNote: { label: 'Check listing', why: '', action: '' } }), shop('c', { pilotState: 'invited', participating: false, statusNote: { label: 'Not opened', why: '', action: '' } }), shop('d', { pilotState: 'invite_expired', participating: false, statusNote: { label: 'Link expired', why: '', action: '' } }), shop('e', { pilotState: 'not_invited', participating: false })], { ranked: [] }, [], 'November 2026');
    expect(s.shops).toEqual({ total: 5, live: 1, liveQuiet: 0, connectedNotLive: 1, invited: 2, notInvited: 1 });
    expect(s.notLive).toEqual({ total: 3, byReason: [{ label: 'Check listing', count: 1 }, { label: 'Link expired', count: 1 }, { label: 'Not opened', count: 1 }] });
  });

  it('a live shop with nothing switched on is counted as live, counted again as quiet, and is not among the shops "not live"', () => {
    const quiet = shop('q', { quiet: true, statusNote: { label: 'Nothing switched on', why: '', action: '' } });
    const s = buildNetworkSummary([shop('a'), quiet, shop('c', { pilotState: 'invited', participating: false, statusNote: { label: 'Not opened', why: '', action: '' } })], { ranked: [] }, [], 'm');
    expect(s.shops).toMatchObject({ live: 2, liveQuiet: 1 });
    expect(s.notLive).toEqual({ total: 1, byReason: [{ label: 'Not opened', count: 1 }] });
  });

  const M = (id: string, now: any, before: any) => ({ retailerId: id, thisMonth: T({ daysWithData: 30, ...now }), lastMonth: T({ daysWithData: 31, ...before }) });
  const line = (s: any, label: RegExp) => s.totals.lines.find((l: any) => label.test(l.label))!;

  it('adds up the month, and compares the same shops per day', () => {
    const s = buildNetworkSummary([], { ranked: [] }, [
      M('a', { views: 1000, calls: 30 }, { views: 1033, calls: 31 }),
      M('b', { views: 500, calls: 30 }, { views: 517, calls: 31 }),
      M('c', { views: 300, calls: 30 }, { views: 310, calls: 0 }),
      { retailerId: 'd', thisMonth: T({ views: 7777, calls: 77, daysWithData: 5 }), lastMonth: T() }, // five days: not counted at all
    ], NOV);
    expect(line(s, /seen/)).toMatchObject({ thisMonth: 1800, sameShopsThisMonth: 1800, before: 1860, change: 0 }); // 30 days against 31: no change per day
    expect(line(s, /Calls/)).toMatchObject({ thisMonth: 90, before: 62, change: 50 });
    expect(s.totals).toMatchObject({ shopsCounted: 3, shopsCompared: 3 });
    // None of these shops has figures from last year, so it falls back to the month before, and says so.
    expect(s.totals).toMatchObject({ basis: 'month_before', beforeLabel: 'the month before' });
    expect(s.totals.note).toMatch(/No shop has figures from the same month last year, so this is compared with the month before, per day/);
  });

  it('a row reconciles: the comparison shows this month for the SAME shops, beside the all-shops total', () => {
    const joined = (id: string) => ({ retailerId: id, thisMonth: T({ views: 100, daysWithData: 30 }), lastMonth: T({ views: 999, daysWithData: 10 }) });
    const s = buildNetworkSummary([], { ranked: [] }, [M('a', { views: 300 }, { views: 310 }), M('b', { views: 300 }, { views: 310 }), M('c', { views: 300 }, { views: 310 }), joined('x'), joined('y'), joined('z')], NOV);
    expect(line(s, /seen/)).toEqual({ label: 'Times shops were seen on Google', thisMonth: 1200, sameShopsThisMonth: 900, before: 930, change: 0 });
    expect(s.totals.note).toMatch(/uses the 3 that have both months in full/);
  });

  it('has no minimum number of shops, and says how many it is across, never "the network"', () => {
    const one = buildNetworkSummary([], { ranked: [] }, [M('a', { calls: 30 }, { calls: 31 })], NOV);
    expect(line(one, /Calls/)).toMatchObject({ thisMonth: 30, before: 31, change: 0 });
    expect(one.totals.note).toMatch(/^Across the 1 connected shop with a full month of figures\./);
    const four = buildNetworkSummary([], { ranked: [] }, [M('a', { calls: 30 }, { calls: 30 }), M('b', { calls: 30 }, { calls: 30 }), M('c', { calls: 30 }, { calls: 30 }), { retailerId: 'x', thisMonth: T({ calls: 9, daysWithData: 30 }), lastMonth: T({ daysWithData: 3 }) }], NOV);
    expect(line(four, /Calls/)).toMatchObject({ thisMonth: 99, sameShopsThisMonth: 90, before: 90 });
    expect(four.totals).toMatchObject({ basis: 'month_before', shopsCounted: 4, shopsCompared: 3 });
    expect(one.totals.note + four.totals.note).not.toMatch(/network/i);
    expect(MIN_SHOPS_FOR_TOTALS).toBe(3); // still the rule for review requests
  });

  it('one day short is not a full month, in this month or the one before', () => {
    const at = (now: number, before: number) => buildNetworkSummary([], { ranked: [] }, [M('a', { calls: 30, daysWithData: now }, { calls: 31, daysWithData: before })], NOV).totals;
    expect(at(30, 31)).toMatchObject({ shopsCounted: 1, shopsCompared: 1 });
    expect(at(30, 30)).toMatchObject({ shopsCounted: 1, shopsCompared: 0, basis: null });
    expect(at(29, 31)).toMatchObject({ shopsCounted: 0, lines: [] });
  });

  it('a month from before the shops joined is said to be where they started, not a result', () => {
    const span = { ...NOV, from: '2026-11-01', to: '2026-11-30' };
    const at = (...dates: string[]) => buildNetworkSummary([], { ranked: [] }, dates.map((d, i) => ({ ...M(`s${i}`, { calls: 30 }, { calls: 31 }), joinedOn: d })), span).totals.note;
    expect(at('2026-12-22', '2026-12-22')).toContain('November 2026 is from before they joined, so it shows where they started.');
    expect(at('2026-12-22')).toContain('is from before it joined, so it shows where it started.');
    expect(at('2026-12-22', '2026-11-15', '2026-10-01')).toContain('2 of 3 joined during or after November 2026, so part of this is from before they joined.');
    expect(at('2026-11-01', '2026-10-01')).not.toMatch(/joined during|started/);
  });

  it('holds the comparison until Google\'s late days are in, and gives no percentage on a small base', () => {
    const three = [M('a', { calls: 3 }, { calls: 2 }), M('b', { calls: 3 }, { calls: 2 }), M('c', { calls: 3 }, { calls: 2 })];
    const early = buildNetworkSummary([], { ranked: [] }, three, { ...NOV, complete: false });
    expect(early.totals).toMatchObject({ lines: [], shopsCounted: 0 }); // the Shops tab does not give the month yet either
    expect(early.totals.note).toMatch(/not all in yet/);
    expect(line(buildNetworkSummary([], { ranked: [] }, three, NOV), /Calls/)).toMatchObject({ before: 6, change: null });
    expect(buildNetworkSummary([], { ranked: [] }, [], NOV).totals.note).toMatch(/No shop has a full month/);
  });

  describe('compared with the same month last year', () => {
    const SPAN = { ...NOV, lastYearLabel: 'November 2025', daysLastYear: 30 };
    const Y = (id: string, now: any, lastYear: any, monthBefore: any = {}) => ({ retailerId: id, thisMonth: T({ daysWithData: 30, ...now }), lastMonth: T({ daysWithData: 31, ...monthBefore }), sameMonthLastYear: T({ daysWithData: 30, ...lastYear }) });

    it('uses last year when the shops have it, and names the month', () => {
      // Against October these shops are well up. Against last November they are level: it was the season.
      const s = buildNetworkSummary([], { ranked: [] }, [
        Y('a', { calls: 60 }, { calls: 60 }, { calls: 31 }), Y('b', { calls: 60 }, { calls: 60 }, { calls: 31 }), Y('c', { calls: 60 }, { calls: 60 }, { calls: 31 }),
      ], SPAN);
      expect(s.totals).toMatchObject({ basis: 'last_year', beforeLabel: 'November 2025', shopsCompared: 3 });
      expect(line(s, /Calls/)).toMatchObject({ thisMonth: 180, sameShopsThisMonth: 180, before: 180, change: 0 });
      expect(s.totals.note).toMatch(/Compared with November 2025 for the same shops, per day, so the time of year is not counted as a change/);
    });

    it('is per day: February in a leap year against an ordinary February is not a rise', () => {
      const FEB = { label: 'February 2028', days: 29, daysBefore: 31, complete: true, lastYearLabel: 'February 2027', daysLastYear: 28 };
      const f = (id: string) => ({ retailerId: id, thisMonth: T({ daysWithData: 29, calls: 290 }), lastMonth: T({ daysWithData: 31 }), sameMonthLastYear: T({ daysWithData: 28, calls: 280 }) });
      expect(line(buildNetworkSummary([], { ranked: [] }, [f('a'), f('b'), f('c')], FEB), /Calls/)).toMatchObject({ before: 840, change: 0 });
    });

    it('uses only the shops that have last year', () => {
      const newListing = (id: string) => ({ retailerId: id, thisMonth: T({ daysWithData: 30, calls: 10 }), lastMonth: T({ daysWithData: 31, calls: 10 }), sameMonthLastYear: T({ daysWithData: 0 }) });
      const three = [Y('a', { calls: 60 }, { calls: 40 }), Y('b', { calls: 60 }, { calls: 40 }), Y('c', { calls: 60 }, { calls: 40 })];
      // Three with last year and three without: compared on the three.
      const s = buildNetworkSummary([], { ranked: [] }, [...three, newListing('x'), newListing('y'), newListing('z')], SPAN);
      expect(s.totals).toMatchObject({ basis: 'last_year', shopsCounted: 6, shopsCompared: 3 });
      expect(line(s, /Calls/)).toMatchObject({ thisMonth: 210, sameShopsThisMonth: 180, before: 120, change: 50 });
      // Three with last year and ONE without: still last year, on the three that have it.
      const s2 = buildNetworkSummary([], { ranked: [] }, [...three, newListing('x')], SPAN);
      expect(s2.totals).toMatchObject({ basis: 'last_year', shopsCounted: 4, shopsCompared: 3 });
    });

    it('a month of noughts from before a listing existed is not "last year": it cannot make a newer shop look like growth', () => {
      // Google can return a nought for every day before a listing existed: 30 stored days, no figures.
      const zeroFilled = (id: string) => ({ retailerId: id, thisMonth: T({ daysWithData: 30, calls: 40, views: 400 }), lastMonth: T({ daysWithData: 31, calls: 40, views: 400 }), sameMonthLastYear: T({ daysWithData: 30 }) });
      const steady = (id: string) => Y(id, { calls: 40, views: 400 }, { calls: 40, views: 400 }, { calls: 40, views: 400 });
      const s = buildNetworkSummary([], { ranked: [] }, [steady('a'), steady('b'), steady('c'), zeroFilled('x'), zeroFilled('y'), zeroFilled('z')], SPAN);
      expect(s.totals).toMatchObject({ basis: 'last_year', shopsCompared: 3 });
      expect(line(s, /Calls/)).toMatchObject({ sameShopsThisMonth: 120, before: 120, change: 0 });   // not 240 against 120
    });

    it('falls back to the month before only when no shop has last year, and says so', () => {
      const s = buildNetworkSummary([], { ranked: [] }, [{ ...Y('a', { calls: 60 }, {}, { calls: 62 }), sameMonthLastYear: T({ daysWithData: 0 }) }, { ...Y('b', { calls: 60 }, {}, { calls: 62 }), sameMonthLastYear: undefined }, { ...Y('c', { calls: 60 }, {}, { calls: 62 }), sameMonthLastYear: T({ daysWithData: 4 }) }], SPAN);
      expect(s.totals).toMatchObject({ basis: 'month_before', beforeLabel: 'the month before' });
      expect(line(s, /Calls/)).toMatchObject({ before: 186, change: 0 });
      expect(s.totals.note).toMatch(/The time of year affects that comparison/);
    });

    it('still waits for Google\'s late days, and still gives no percentage on a small base', () => {
      const three = [Y('a', { calls: 3 }, { calls: 2 }), Y('b', { calls: 3 }, { calls: 2 }), Y('c', { calls: 3 }, { calls: 2 })];
      expect(buildNetworkSummary([], { ranked: [] }, three, { ...SPAN, complete: false }).totals.basis).toBeNull();
      expect(line(buildNetworkSummary([], { ranked: [] }, three, SPAN), /Calls/)).toMatchObject({ before: 6, change: null });
    });
  });

  it('summarises improvement on last year, and the top five movers', () => {
    const ranked = [entry('a', 'Strong rise', 60, 1), entry('b', 'Rising', 20, 2), entry('c', 'Steady', 2, 3), entry('d', 'Falling', -30, 4), entry('e', 'Rising', 12, 5), entry('f', 'Steady', 0, 6)];
    const s = buildNetworkSummary(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => shop(id)), { ranked }, [], 'm');
    expect(s.improvement).toEqual({ rising: 3, steady: 2, falling: 1, tooEarly: 2, unread: 0, medianActionsChange: 7 });
    expect(s.topMovers.map((m) => m.name)).toEqual(['Shop a', 'Shop b', 'Shop c', 'Shop d', 'Shop e']);
  });

  it('lists shops with ads, their spend as entered, and what changed alongside', () => {
    const s = buildNetworkSummary([
      shop('a', { adStartDate: '2026-10-01', adSpend: '£250', adChange: { key: 'clear_rise', label: 'Clear rise', detail: 'up 30%', flag: false } }),
      shop('b', { adStartDate: '2026-10-01', adSpend: '£250', adChange: { key: 'no_clear_change', label: 'No clear change', detail: 'up 2%', flag: true } }),
      shop('c', { adStartDate: '2026-11-10', adSpend: null, adChange: { key: 'too_early', label: 'Too early to say', detail: '', flag: false } }),
      shop('d'),
    ], { ranked: [] }, [], 'm');
    expect(s.ads).toMatchObject({ withSpend: 2, clearRise: 1, noClearChange: 1, tooEarlyOrFew: 1, flagged: 1 });
    expect(s.ads.shops.map((a) => a.name)).toEqual(['Shop a', 'Shop b', 'Shop c']);
  });

  it('carries no contact detail and claims no cause', () => {
    const src = readFileSync(new URL('./network-summary.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/contact_email|phone_number|\.email\b/);
    const page = readFileSync(new URL('../app/console/console-client.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/They show what happened, not what caused it/);
    expect(src).not.toMatch(/worth it/);
    expect(page).not.toMatch(/because of (your|the) ads|thanks to|driven by/i);
  });
});
