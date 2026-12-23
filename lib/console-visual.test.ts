import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { wayOf, stageOf, adPeriod, adBands, axisMonths, placeOf, bandPlace, scaleFor, smallNumbers } from './console-visual';
import { monthByMonth, loadMonthByMonth, type TrendShop } from './console-figures';
import { DAILY_METRICS, addDaysIso, type MetricRow } from './metrics';
import { STELLAR_PRIVACY, STELLAR_TERMS } from './stellar-legal';
import { Arrow, ChangeBar, ScoreBar, ScoreRing, Spark, TrendChart } from '../app/console/charts';
import { adLabel } from '../app/console/overview';
import Shops from '../app/console/shops';

const NOW = new Date('2026-12-23T10:00:00Z');
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const rowsFor = (from: string, to: string, value: number): MetricRow[] => { const out: MetricRow[] = []; for (let d = from; d <= to; d = addDaysIso(d, 1)) for (const metric of DAILY_METRICS) out.push({ date: d, metric, value }); return out; };
const ALL = rowsFor('2025-06-29', '2026-12-21', 1);
const S = (retailerId: string, o: Partial<TrendShop> = {}): TrendShop => ({ retailerId, joinedOn: '2026-12-22', rows: ALL, ...o });
const draw = (el: any) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const chart = (m: ReturnType<typeof monthByMonth>, o: any = {}) => draw(h(TrendChart, { months: [...m.months].reverse(), figure: 'calls', name: 'Calls', today: m.today, joins: m.joins, across: 'across the 2 connected shops', bands: m.ads.map((b) => ({ ...b, label: adLabel(b.shops, m.shops) })), ...o }));

describe('arrows', () => {
  it('need 5% and three more or fewer, and ten to start from', () => {
    expect([wayOf(17, 35), wayOf(808, 1167), wayOf(102, 103), wayOf(55, 58), wayOf(100, 94), wayOf(100, 95.5), wayOf(20, 22), wayOf(9, 40)]).toEqual(['up', 'up', 'level', 'up', 'down', 'level', 'level', 'few']);
  });
  it('say the way in words, and are grey until settled', () => {
    const a = (way: any, settled: boolean) => draw(h(Arrow, { way, settled, than: 'last year' }));
    expect(words(a('up', false))).toContain('Up on last year'); expect(a('up', false)).not.toContain('settled'); expect(a('up', true)).toContain('cv-arrow--settled');
    expect(a('few', true)).not.toMatch(/<svg|settled/); expect(words(a('few', true))).toContain('Too few to compare with last year');
    expect(src('app/stellar.css')).toMatch(/\.cv-arrow svg \{ fill: var\(--cv-last\)/);
  });
});

describe('a dot for each shop', () => {
  const s = (o: any = {}) => ({ retailerId: 'x', name: 'X', town: null, rep: null, statusKey: '', statusNote: null, linkMade: false, linkOpened: false, participating: false, scoreAtActivation: null, firstPostApprovedAt: null, postWaiting: false, ...o });
  it('is shaded by the furthest step reached, and not known is not "no link"', () => {
    expect([s(), s({ linkMade: true }), s({ linkMade: true, linkOpened: true }), s({ participating: true }), s({ participating: true, scoreAtActivation: 0 }), s({ participating: true, firstPostApprovedAt: 'x' })].map((x) => stageOf(x))).toEqual([0, 1, 2, 3, 4, 5]);
    expect([stageOf(s(), false), stageOf(s({ participating: true }), false)]).toEqual([null, 3]);
  });
});

describe('the months', () => {
  it('last year is only given for a month every shop has in full, with real figures', () => {
    const gap = ALL.filter((r) => r.date !== '2025-08-09'), late = [...rowsFor('2025-06-29', '2025-09-30', 0), ...rowsFor('2025-10-01', '2026-12-21', 1)];
    const has = (...shops: TrendShop[]) => monthByMonth(shops, NOW).months.filter((m) => m.lastYear).map((m) => m.month).reverse();
    expect(has(S('a'), S('b'))).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(has(S('a'), S('b', { rows: late }))).toEqual(['2026-10', '2026-11']);
    // The gap in August 2025 shortens the months shown for all, and nobody is dropped.
    const m = monthByMonth([S('a'), S('b', { rows: gap })], NOW); expect([m.shops, m.months.length, m.months.at(-1)!.month]).toEqual([2, 15, '2025-09']);
  });
  it('stops at eighteen, and needs twelve', () => {
    expect(monthByMonth([S('a', { rows: rowsFor('2024-01-01', '2026-12-21', 1) })], NOW).months).toHaveLength(18);
    expect(monthByMonth([S('a', { rows: rowsFor('2024-01-01', '2026-12-21', 1) })], NOW).months.every((m) => m.lastYear)).toBe(true);
    const short = monthByMonth([S('a', { rows: rowsFor('2026-01-01', '2026-12-21', 1) })], NOW); expect([short.shops, short.months.length, short.each.a.months.length]).toEqual([0, 0, 11]);
  });
  it('each shop has its own, and a month not held is left out, never nought', () => {
    const e = monthByMonth([S('a'), S('b', { rows: ALL.filter((r) => r.date !== '2026-03-31') })], NOW).each;
    expect(e.a.months).toHaveLength(17); expect(e.b.months.map((m) => m.month)).not.toContain('2026-03'); expect(e.b.months).toHaveLength(16);
  });
  it('asks for the ad dates, and for nothing from before Google\'s history', async () => {
    const asked: any[] = [];
    const db = { from: (t: string) => { const q: any = { sel: '', f: {} }; for (const k of ['select', 'eq', 'in', 'order', 'gte', 'lte', 'range']) q[k] = (...a: any[]) => { q.f[k + (k === 'select' ? '' : a[0])] = a; return q; };
      q.then = (ok: any) => { asked.push([t, q.f]); return ok({ error: null, data: t === 'retailers' ? [{ id: 'r', user_id: 'u', ad_start_date: '2026-10-01', ad_end_date: '2026-11-15' }] : t === 'users' ? [{ id: 'u', profiles: [{ id: 'p', created_at: '2026-12-22T09:00:00Z', google_location_name: 'l' }] }] : ALL.filter((r) => r.date >= q.f.gtedate[1] && r.date <= q.f.ltedate[1]) }); }; return q; } };
    const m = await loadMonthByMonth(db as any, 't', NOW);
    expect(m.ads).toEqual([{ from: '2026-10-01', to: '2026-11-15', shops: 1 }]); expect(m.each.r.ad).toEqual({ from: '2026-10-01', to: '2026-11-15', running: false });
    expect(asked[0][1].select[0]).toContain('ad_start_date, ad_end_date');
    const from = asked.filter(([t]) => t === 'daily_metrics').map(([, f]) => f.gtedate[1]).sort(); expect(from).toHaveLength(6); expect(from[0]).toBe('2025-06-01');
  });
});

describe('ads', () => {
  it('run from the start to the end, or to today; never before they start', () => {
    expect(adPeriod('2026-10-01', '2026-10-31', '2026-12-23')).toEqual({ from: '2026-10-01', to: '2026-10-31', running: false });
    expect(adPeriod('2026-10-01', null, '2026-12-23')).toEqual({ from: '2026-10-01', to: '2026-12-23', running: true });
    expect(adPeriod('2026-12-01', '2027-01-31', '2026-12-23')).toEqual({ from: '2026-12-01', to: '2026-12-23', running: true });
    expect([adPeriod(null, null, '2026-12-23'), adPeriod('2027-01-01', null, '2026-12-23'), adPeriod('2026-10-02', '2026-10-01', '2026-12-23')]).toEqual([null, null, null]);
  });
  it('many shops\' ads become bands that say how many had them', () => {
    expect(adBands([{ from: '2026-10-01', to: '2026-10-20' }, { from: '2026-10-11', to: '2026-10-31' }])).toEqual([{ from: '2026-10-01', to: '2026-10-10', shops: 1 }, { from: '2026-10-11', to: '2026-10-20', shops: 2 }, { from: '2026-10-21', to: '2026-10-31', shops: 1 }]);
    expect(adBands([{ from: '2026-10-01', to: '2026-10-10' }, { from: '2026-10-11', to: '2026-10-20' }])).toEqual([{ from: '2026-10-01', to: '2026-10-20', shops: 1 }]);
    expect(adBands([])).toEqual([]);
    // A single day, and the last day of a longer one, both count.
    expect(adBands([{ from: '2026-10-01', to: '2026-10-01' }, { from: '2026-10-01', to: '2026-10-05' }])).toEqual([{ from: '2026-10-01', to: '2026-10-01', shops: 2 }, { from: '2026-10-02', to: '2026-10-05', shops: 1 }]);
  });
  it('are shaded with "while ads ran", and nothing claims they did anything', () => {
    const m = monthByMonth([S('a', { adStart: '2026-10-01', adEnd: '2026-11-15' }), S('b')], NOW), out = chart(m);
    expect(out).toContain('While ads ran for 1 of 2 shops'); expect((out.match(/class="cv-band"/g) || []).length).toBe(2); // the key and the band
    expect(chart(monthByMonth([S('a'), S('b')], NOW))).not.toMatch(/cv-band|ads ran/);
    for (const f of ['app/console/charts.tsx', 'app/console/overview.tsx', 'app/console/shops.tsx', 'app/console/console-client.tsx']) expect(src(f)).not.toMatch(/because of (your|the) ads|thanks to|driven by|results? of (your|the) ads/i);
  });
});

describe('the chart', () => {
  const m = monthByMonth([S('a'), S('b')], NOW);
  it('goes on to the month we are in, which has no point and says why', () => {
    expect([axisMonths('2026-11', '2027-02-03'), axisMonths('2025-07', '2026-12-23').length]).toEqual([['2026-11', '2026-12', '2027-01', '2027-02'], 18]);
    const out = chart(m); expect(out).toContain('cv-open'); expect(words(out)).toContain('November 2026: 60');
    // 17 months and one unfinished: the line stops at November.
    expect(out.match(/class="cv-line cv-draw"[^>]* d="([^"]+)"/)![1].match(/[ML]/g)).toHaveLength(17);
  });
  it('marks the day Stellar joined, and says what comes before it', () => {
    const out = chart(m); expect(out).toContain('Stellar joined'); expect(out).toContain('Before joining'); expect(words(out)).toContain('Stellar joined on 22 December 2026. Everything before the line is from before joining.');
    const two = chart(monthByMonth([S('a', { joinedOn: '2026-05-05' }), S('b')], NOW));
    expect(two).toContain('cv-join--more'); expect(words(two)).toContain('The first shop joined on 5 May 2026, and each short line marks another.');
    // Off the left of the chart: no marker, and none claimed.
    expect(chart(monthByMonth([S('a', { joinedOn: '2024-01-01' })], NOW))).not.toContain('Stellar joined');
  });
  it('breaks the line at a month not held, and draws last year only where there is one', () => {
    const e = monthByMonth([S('a', { rows: ALL.filter((r) => r.date !== '2026-03-31') })], NOW).each.a;
    const out = draw(h(TrendChart, { months: e.months, figure: 'actions', name: 'All', today: '2026-12-23', joins: [], across: 'for A', bands: [] }));
    expect(out.match(/class="cv-line cv-draw"/g)).toHaveLength(2);
    expect(out.match(/class="cv-last" d="([^"]+)"/g)!.at(-1)!.match(/[ML]/g)).toHaveLength(5);
    expect(chart(m)).toContain('The same month last year');
  });
  it('places days, cuts bands to fit, and always starts from nought', () => {
    const axis = ['2026-10', '2026-11']; expect([placeOf('2026-10-01', axis), placeOf('2026-11-16', axis), placeOf('2026-12-01', axis)]).toEqual([0, 1.5, null]);
    expect(bandPlace({ from: '2026-09-15', to: '2026-10-31' }, axis)).toEqual({ from: 0, to: 1 }); expect(bandPlace({ from: '2026-11-16', to: '2027-01-01' }, axis)).toEqual({ from: 1.5, to: 2 }); expect(bandPlace({ from: '2026-01-01', to: '2026-09-30' }, axis)).toBeNull();
    for (const max of [0, 1, 3, 49, 125, 1954, 98765]) { const t = scaleFor(max); expect(t[0]).toBe(0); expect(t.at(-1)!).toBeGreaterThanOrEqual(max); expect(t.length).toBeLessThanOrEqual(7); expect(t.every(Number.isInteger)).toBe(true); }
  });
  it('says when the numbers are small', () => { expect([smallNumbers([21, 28, 49, 26, 60]), smallNumbers([123, 117, 40]), smallNumbers([])]).toEqual([true, false, false]); });
  it('a small line needs two months', () => { const [a, b] = m.each.a.months; expect(draw(h(Spark, { months: [a], figure: 'calls', label: 'x' }))).toBe(''); expect(draw(h(Spark, { months: [a, b], figure: 'calls', label: 'x' }))).toContain('aria-label="x"'); });
});

describe('scores, changes and shop rows', () => {
  it('a score always has its number, and none is not nought', () => {
    expect(words(draw(h(ScoreBar, { score: 64 })))).toContain('64 of 100'); expect(draw(h(ScoreBar, { score: null }))).toContain('No score yet');
    expect(draw(h(ScoreRing, { score: 64, start: 55 }))).toContain('55 at joining'); expect(draw(h(ScoreRing, { score: 64, start: 64 }))).not.toContain('at joining');
    expect(draw(h(ChangeBar, { change: -20, most: 40 }))).toMatch(/cv-change-down" style="width:25%;left:25%/);
    // Everyone within 2%: the bars stay small. A full bar is never less than 25%.
    expect(draw(h(ChangeBar, { change: 2, most: 2 }))).toContain('width:4%');
  });
  const shop = (i: number) => ({ retailerId: `r${i}`, name: `Shop ${i}`, town: 'T', pilotState: 'live', statusNote: null, rep: null, latestScore: 50, participating: true }) as any;
  it('shows twelve, then the rest on tap, and says what it is waiting for', () => {
    const out = (n: number, months: any) => words(draw(h(Shops, { shops: Array.from({ length: n }, (_, i) => shop(i)), states: { live: 'Live' }, months })));
    expect(out(98, null)).toContain('Show all 98 connected shops'); expect(out(98, null)).not.toContain('Shop 12'); expect(out(12, null)).not.toContain('Show all');
    expect(out(1, null)).toContain('Loading the months'); expect(out(1, 'failed')).toContain('could not be loaded'); expect(out(0, null)).toContain('No connected shop to show here yet.');
    const m = monthByMonth([S('r0')], NOW); expect(out(1, m)).toContain('90 calls, directions and clicks in November 2026');
  });
});

describe('dark mode, colour and the notice', () => {
  const css = src('app/stellar.css');
  it('is the console\'s alone, with the black logo on a white strip', () => {
    const dark = css.slice(css.indexOf('@media (prefers-color-scheme: dark)')); expect(css.split('prefers-color-scheme').length).toBe(2);
    expect(dark).toMatch(/\.sl-console \.sl-header \{ background: #FFFFFF/); expect(src('app/console/console-client.tsx')).toContain('className="sl-console"'); expect(src('app/console/console-client.tsx')).not.toContain('tone="white"');
    for (const line of dark.slice(0, dark.indexOf('@media (forced')).split('\n').filter((l) => /^\s+[.h].*\{/.test(l))) expect(line).toContain('.sl-console');
  });
  it('the approved line is in the privacy notice, in the app and the static page, and not the terms', () => {
    const line = 'Your Google performance figures include up to 18 months from before you joined Stellar Local.';
    const after = STELLAR_PRIVACY.sections.find((s) => s.id === 'tarkett')!.after!; expect(after[0]).toBe(line);
    expect(src('stellar-site/privacy/index.html')).toContain(`<p>${line}</p>`); expect(JSON.stringify(STELLAR_TERMS)).not.toContain(line); expect(src('stellar-site/terms/index.html')).not.toContain(line);
  });
});
