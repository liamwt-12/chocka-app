import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { monthOpen, whyNone, wayOf, stageOf, adPeriod, adBands, axisMonths, placeOf, bandPlace, scaleFor, smallNumbers } from './console-visual';
import { monthByMonth, loadMonthByMonth, sumOver, type TrendShop } from './console-figures';
import { DAILY_METRICS, addDaysIso, type MetricRow } from './metrics';
import { STELLAR_PRIVACY, STELLAR_TERMS } from './stellar-legal';
import { Arrow, ChangeBar, ScoreBar, ScoreRing, Spark, TrendChart } from '../app/console/charts';
import Overview, { adLabel, REACHED } from '../app/console/overview';
import { savedColours, saveColours } from './console-colours';
import { rolloutStrip } from './console-rollout';
import Shops, { Panel } from '../app/console/shops';
import { couldReach } from './console-reach';
import { scoreProfile } from './audit';
import { snapshotRow } from './score-snapshots';
import { whatHappened } from './console-rollout';
import { weeksBefore } from './console-figures';
import { Ads, WeekShort } from '../app/console/overview';

const NOW = new Date('2026-12-23T10:00:00Z');
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const rowsFor = (from: string, to: string, value: number): MetricRow[] => { const out: MetricRow[] = []; for (let d = from; d <= to; d = addDaysIso(d, 1)) for (const metric of DAILY_METRICS) out.push({ date: d, metric, value }); return out; };
const ALL = rowsFor('2025-06-29', '2026-12-21', 1);
const S = (retailerId: string, { rows = ALL, ...o }: Partial<TrendShop> & { rows?: MetricRow[] } = {}): TrendShop => ({ retailerId, joinedOn: '2026-12-22', sum: sumOver(rows), ...o });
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
  // A stand-in database for one shop that joined on 22 December, holding every day in ALL.
  const one = (answer?: (asked: string[][]) => any) => {
    const asked: any[] = [], selects: string[] = [];
    const db: any = { asked, selects,
      from: (t: string) => { const q: any = {}; for (const k of ['eq', 'in', 'order']) q[k] = () => q; q.select = (c: string) => { selects.push(`${t}: ${c}`); return q; };
        q.then = (ok: any) => ok({ error: null, data: t === 'retailers' ? [{ id: 'r', user_id: 'u', ad_start_date: '2026-10-01', ad_end_date: '2026-11-15' }] : [{ id: 'u', profiles: [{ id: 'p', created_at: '2026-12-22T09:00:00Z', google_location_name: 'l' }] }] }); return q; },
      rpc: async (name: string, a: any) => { asked.push([name, a.p_periods]); return answer ? answer(a.p_periods) : { error: null, data: a.p_periods.map(([, from, to]: string[]) => { const s = sumOver(ALL)(from, to); return [s.days, s.views, s.calls, s.directions, s.websiteClicks]; }) }; } };
    return db;
  };
  it('asks the database for sums only, in one question: thirty months and the four weeks before joining, never the days themselves', async () => {
    const db = one(), m = await loadMonthByMonth(db, 't', NOW);
    expect(m.ads).toEqual([{ from: '2026-10-01', to: '2026-11-15', shops: 1 }]); expect(m.each.r.ad).toEqual({ from: '2026-10-01', to: '2026-11-15', running: false });
    expect(db.selects[0]).toContain('ad_start_date, ad_end_date'); expect(db.selects.join()).not.toContain('daily_metrics');
    expect(db.asked).toHaveLength(1); const [name, periods] = db.asked[0]; expect(name).toBe('metric_period_sums'); expect(periods).toHaveLength(31);
    expect(periods[0]).toEqual(['p', '2024-06-01', '2024-06-30']); expect(periods[29]).toEqual(['p', '2026-11-01', '2026-11-30']); expect(periods[30]).toEqual(['p', '2026-11-21', '2026-12-18']);
    expect(m.each.r.before).toMatchObject({ from: '2026-11-21', to: '2026-12-18', calls: 28 });
    expect(m).toEqual(monthByMonth([S('r', { adStart: '2026-10-01', adEnd: '2026-11-15' })], NOW));
  });
  it('each figure lands under its own name', async () => {
    const m = await loadMonthByMonth(one((a) => ({ error: null, data: a.map(([, from, to]) => [sumOver(ALL)(from, to).days, 400, 30, 20, 10]) })), 't', NOW), as = { views: 400, calls: 30, directions: 20, websiteClicks: 10 };
    expect(m.months[0]).toMatchObject({ ...as, lastYear: as }); expect(m.each.r.before).toMatchObject(as);
  });
  it('an error, or an answer with anything missing, is a failure and never a short total', async () => {
    await expect(loadMonthByMonth(one(() => ({ data: null, error: { message: 'timeout' } })), 't', NOW)).rejects.toThrow(/timeout/);
    await expect(loadMonthByMonth(one((a) => ({ error: null, data: a.slice(1).map(() => [30, 1, 1, 1, 1]) })), 't', NOW)).rejects.toThrow(/incomplete/);
    await expect(loadMonthByMonth(one(() => ({ error: null, data: null })), 't', NOW)).rejects.toThrow(/incomplete/);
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
    // Figures that stop in September: October and November are finished, so they are gaps.
    expect([monthOpen('2026-12', '2026-12-23'), monthOpen('2026-11', '2026-12-23'), monthOpen('2026-11', '2026-12-05'), monthOpen('2026-11', '2026-12-04')]).toEqual([true, false, false, true]);
    expect(['2026-09', '2026-11', '2026-12'].map((m) => whyNone(m, '2026-12-23'))).toEqual(['not held in full', 'not held in full', 'not finished yet']); expect(src('app/console/charts.tsx')).toContain('whyNone(m, today)'); expect(src('app/console/charts.tsx')).not.toContain('not finished yet');
    const old = monthByMonth([S('a', { rows: ALL.filter((r) => r.date < '2026-10-01') })], NOW).each.a.months, stopped = draw(h(TrendChart, { months: old, figure: 'calls', name: 'Calls', today: '2026-12-23', joins: [], across: 'x', bands: [] }));
    const wide = (html: string) => Number(html.match(/class="cv-open"[^>]* width="([\d.]+)"/)![1]); expect(old).toHaveLength(15); expect(wide(stopped)).toBeCloseTo(wide(out), 5);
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
    expect(draw(h(ScoreRing, { score: 64 }))).toContain('aria-label="64 out of 100"'); expect(draw(h(ScoreRing, { score: 64 }))).not.toContain('cv-ring-reach'); expect(draw(h(ScoreRing, { score: 93, from: 64 }))).toContain('cv-ring-reach');
    expect(words(draw(h(ScoreBar, { score: 64, reach: 93 })))).toContain('64 of 100, could reach 93'); for (const reach of [64, 50, null]) expect(draw(h(ScoreBar, { score: 64, reach }))).not.toContain('reach');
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
  const css = src('app/stellar.css'), client = src('app/console/console-client.tsx');
  it('is the console\'s alone, with the black logo on a white strip', () => {
    expect(css).not.toContain('prefers-color-scheme'); expect(client).not.toContain('matchMedia');
    const dark = css.split('\n').filter((l) => l.includes('data-console="dark"')); expect(dark.length).toBeGreaterThan(4);
    // Nothing dark reaches another page: every dark rule is inside the console, except the page behind it, which only the console's switch turns on.
    for (const l of dark) for (const one of l.slice(0, l.indexOf('{')).split(',')) expect(one.trim(), l).toMatch(/^html\[data-brand="stellar"\]\[data-console="dark"\]( body| \.sl-console.*)?$/);
    expect(dark.filter((l) => !l.includes('.sl-console')).every((l) => /\{ background: #161616 !important; \}$/.test(l))).toBe(true);
    expect(dark.some((l) => l.includes('.sl-console .sl-header { background: #FFFFFF'))).toBe(true); expect(client).toContain('className="sl-console"'); expect(client).not.toContain('tone="white"');
    // Only the console's own page sets it, and it is taken off again on the way out. Light until somebody chooses.
    expect(client).toContain("useState<Colours>('light')"); expect(client).toContain('delete document.documentElement.dataset.console');
    for (const f of ['app/layout.tsx', 'components/stellar/ui.tsx']) expect(src(f)).not.toContain('dataset.console');
  });
  it('the approved line is in the privacy notice, in the app and the static page, and not the terms', () => {
    const line = 'Your Google performance figures include up to 18 months from before you joined Stellar Local.';
    const after = STELLAR_PRIVACY.sections.find((s) => s.id === 'tarkett')!.after!; expect(after[0]).toBe(line);
    expect(src('stellar-site/privacy/index.html')).toContain(`<p>${line}</p>`); expect(JSON.stringify(STELLAR_TERMS)).not.toContain(line); expect(src('stellar-site/terms/index.html')).not.toContain(line);
  });
});

describe('what a score could reach', () => {
  const NAMES = { description: [15, 15], hours: [12, 12], services: [0, 12], categories: [0, 8], photos: [10, 10], recentPhotos: [0, 5], reviews: [4, 8], phone: [5, 5], website: [5, 5], attributes: [5, 5], serviceArea: [5, 5], posts: [0, 5], specialHours: [3, 3], googleUpdates: [0, 2] } as Record<string, number[]>;
  const snap = (o: Record<string, number[]> = {}, detail = '63/73 replied') => { const all = { ...NAMES, ...o }; return { measured_at: '2026-12-22T10:00:00Z', total: Object.values(all).reduce((n, [x]) => n + x, 0), checks: Object.entries(all).map(([key, [score, max]]) => ({ key, score, max, detail: key === 'reviews' ? detail : '' })) }; };
  it('adds the points for jobs we can do, and no others: 64 could reach 89, with replies kept apart', () => {
    expect(couldReach(snap(), 64)).toEqual({ score: 89, measuredOn: '2026-12-22', replyPoints: 4, gains: [{ key: 'services', label: 'Services listed', points: 12 }, { key: 'categories', label: 'More categories', points: 8 }, { key: 'posts', label: 'A post in the last 30 days', points: 5 }] });
    // Photos, hours, website, extra details: the shop's own. Not counted.
    expect(couldReach(snap({ photos: [0, 10], hours: [0, 12], website: [0, 5], attributes: [0, 5] }), 32)!.score).toBe(57);
    expect(couldReach(snap({ services: [12, 12], categories: [8, 8], posts: [5, 5], reviews: [8, 8] }), 93)).toMatchObject({ score: 93, gains: [], replyPoints: 0 });
    expect(couldReach(snap({}, 'No reviews yet'), 64)!.replyPoints).toBe(0);
  });
  it('is not worked out when the checks are missing, or are not the score on the page', () => {
    expect([couldReach(null, 64), couldReach({ ...snap(), checks: [] }, 64), couldReach(snap(), 70), couldReach(snap(), null), couldReach({ ...snap(), total: 60 }, 60), couldReach({ ...snap(), total: 60 }, 64)]).toEqual([null, null, null, null, null, null]);
  });
  it('uses the names and points of the real scoring rules', () => {
    const audit = scoreProfile({ location: {}, attributes: {}, media: {}, reviews: { reviews: [{ starRating: 'FIVE' }] }, posts: {}, googleUpdated: null });
    const r = couldReach(snapshotRow('p', 't', audit, 'connect') as any, audit.score)!;
    expect(r.gains.map((g) => [g.key, g.points]).sort()).toEqual([['categories', 8], ['description', 15], ['posts', 5], ['services', 12]]);
    expect(r.replyPoints).toBe(8);
  });
});

describe('before and after', () => {
  it('before is the four weeks up to the day before joining, held in full, and only days Google has finished', () => {
    expect(weeksBefore(sumOver(ALL), '2026-06-10', NOW)).toMatchObject({ from: '2026-05-13', to: '2026-06-09', calls: 28 });
    expect(weeksBefore(sumOver(ALL), '2026-12-22', NOW)).toMatchObject({ from: '2026-11-21', to: '2026-12-18' });
    expect(weeksBefore(sumOver(ALL.filter((r) => r.date !== '2026-05-20')), '2026-06-10', NOW)).toBeNull();
  });
  const opened = (o: any, joinedOn = '2026-06-10') => { const s: any = { retailerId: 'r0', name: 'Shop', town: null, pilotState: 'live', statusNote: null, rep: null, participating: true, joinedOn, scoreAtActivation: 55, latestScore: 64, reach: null, weeks: null, weeksReadyOn: null, improvement: null, ...o };
    return words(draw(h(Panel, { shop: s, trend: monthByMonth([S('r0', { joinedOn })], NOW).each.r0, today: '2026-12-23', months: monthByMonth([], NOW) }))); };
  const sums = { views: 100, calls: 20, directions: 20, websiteClicks: 20 };
  it('shows now only from weeks wholly since joining, and warns about the season', () => {
    const t = opened({ weeks: { now: sums, lastYear: { ...sums, calls: 10 }, settled: true } });
    expect(t).toContain('Four weeks before it joined 13 May 2026 to 9 June 2026'); expect(t).toContain('All since it joined'); expect(t).toContain('Up on last year (10)'); expect(t).toContain('the season alone can make them differ');
    const early = opened({ weeks: { now: sums, lastYear: null, settled: false }, weeksReadyOn: '2027-01-23' }, '2026-12-22');
    expect(early).toContain('Its first four full weeks with us can be shown from 23 January 2027.'); expect(early).not.toContain('All since it joined');
  });
  it('could reach says it is not a forecast, and promises nothing', () => {
    const t = opened({ reach: { score: 76, measuredOn: '2026-12-22', replyPoints: 4, gains: [{ key: 'services', label: 'Services listed', points: 12 }] } });
    expect(t).toContain('Could reach With the jobs we can do for it 76 +12 Services listed Replies, not in the total +4 more if every review is answered. We only reply to 4 and 5 star reviews. The shop answers the rest itself.'); expect(t).toContain('It is not a forecast, and says nothing about calls or customers.'); expect(opened({ reach: { score: 64, measuredOn: '2026-12-22', replyPoints: 0, gains: [] } })).not.toContain('Replies, not');
    expect(t).not.toMatch(/will reach|expected|predict|more calls|more customers/i); expect(opened({})).toContain('Not known until the score is next measured.');
  });
});

describe('the week at a glance, and ads', () => {
  const ev = (kind: any, shopId: string, at = '2026-12-22T10:00:00Z') => ({ kind, shopId, name: shopId, at });
  it('five counts of shops, each once, and the list on tap', () => {
    const w = whatHappened([ev('connected', 'a'), ev('connected', 'b'), ev('listing', 'a'), ev('listing', 'a', '2026-12-21T10:00:00Z'), ev('opened', 'a', '2026-12-01T10:00:00Z')] as any, NOW);
    expect(w.counts).toEqual({ connected: 2, listing: 1 });
    const html = draw(h(WeekShort, { week: w })); expect(words(html)).toContain('0 Links made 0 Links opened 2 Connected 0 First scores 1 Listing changed Show which shops'); expect(html.indexOf('<details')).toBeLessThan(html.indexOf('22 December')); expect(html).not.toContain('<details open');
    expect(words(draw(h(WeekShort, { week: { ...w, partial: true } })))).toContain('n/a Links made n/a Links opened 2 Connected');
  });
  it('says plainly that dates cannot be typed in here, and how to send them', () => {
    const none = draw(h(Ads, { shops: [] })); expect(none).toContain('id="ads"'); expect(words(none)).toContain('You cannot type these in here yet.'); expect(none).toContain('href="mailto:hello@stellarlocal.co.uk?subject='); expect(words(none)).toContain('No ad dates have been added for any connected shop.');
    const some = words(draw(h(Ads, { shops: [{ retailerId: 'a', name: 'A Shop', participating: true, adStartDate: '2026-10-01', adEndDate: null, adSpend: '£250' }] as any }))); expect(some).toContain('A Shop 1 October 2026 No end date £250');
  });
});

describe('rules that had no test', () => {
  const shop = (id: string, o: any = {}) => ({ retailerId: id, name: id, town: null, participating: false, linkMade: false, linkOpened: false, scoreAtActivation: null, firstPostApprovedAt: null, postWaiting: false, ...o }) as any;
  const SHOPS = [shop('none'), shop('made', { linkMade: true }), shop('opened', { linkMade: true, linkOpened: true }), shop('in', { linkMade: true, participating: true }), shop('scored', { linkMade: true, participating: true, scoreAtActivation: 50 }), shop('posted', { linkMade: true, participating: true, scoreAtActivation: 50, firstPostApprovedAt: 'x' })];
  const home = (o: any = {}, months: any = null, posts = true, links = true) => draw(h(Overview, { data: { shops: SHOPS, rollout: rolloutStrip(SHOPS, posts, links), linksKnown: links, figuresUnread: 0, starting: null, needsCall: [], week: whatHappened([], NOW), ...o }, months } as any));
  const dots = (html: string) => (html.match(/<div class="cv-dots".*?<\/div>/)![0].match(/class="cv-(s|unk)[^"]*"/g) || []).map((c) => c.slice(7, -1));
  it('ads are only shaded for shops in the total', () => {
    const m = monthByMonth([S('a'), S('b', { adStart: '2026-10-01', rows: ALL.filter((r) => r.date !== '2026-05-05') })], NOW);
    expect([m.shops, m.connected, m.ads]).toEqual([1, 2, []]); expect(m.each.b.ad).not.toBeNull();
  });
  it('the ad words claim no cause', () => {
    expect([adLabel(1, 1), adLabel(2, 5)]).toEqual(['While ads ran', 'While ads ran for 2 of 5 shops']);
    expect(words(home({}, monthByMonth([S('a', { adStart: '2026-10-01' })], NOW)))).toContain('The shading shows when ads ran. It does not show what they did.');
  });
  it('the summary arrows follow the four-week rule', () => { expect(client()).toContain('settled={s.totals.settled}'); });
  const client = () => src('app/console/console-client.tsx');
  it('each step lists the shops it counts', () => {
    for (const step of rolloutStrip(SHOPS, true, true)) expect([step.key, SHOPS.filter(REACHED[step.key]).length]).toEqual([step.key, step.count]);
    expect(SHOPS.filter(REACHED.opened).map((s) => s.name)).toEqual(['opened', 'in', 'scored', 'posted']); expect(SHOPS.filter(REACHED.score).map((s) => s.name)).toEqual(['scored', 'posted']);
  });
  it('dots when the links cannot be read, and an unread step cannot be pressed', () => {
    expect(dots(home())).toEqual(['cv-s5', 'cv-s4', 'cv-s3', 'cv-s2', 'cv-s1', 'cv-s0']); expect(home()).not.toMatch(/disabled=""|cv-unsure/);
    const html = home({}, null, true, false); expect(dots(html)).toEqual(['cv-s5', 'cv-s4', 'cv-s3', 'cv-unknown', 'cv-unknown', 'cv-unknown']);
    expect((html.match(/<button[^>]*disabled=""[^>]*><b>n\/a<\/b>/g) || []).length).toBe(2); expect((html.match(/<b>n\/a<\/b>/g) || []).length).toBe(2);
  });
  it('dots when approved posts cannot be read say they may have got further', () => {
    const blind = SHOPS.map((s) => ({ ...s, firstPostApprovedAt: null })), html = home({ shops: blind, rollout: rolloutStrip(blind, false, true) });
    expect(dots(html)).toEqual(['cv-s4 cv-unsure', 'cv-s4 cv-unsure', 'cv-s3 cv-unsure', 'cv-s2', 'cv-s1', 'cv-s0']); expect(words(html)).toContain('Approved posts could not be read just now. A dot with a dashed ring may have got further than its shade shows.');
  });
  it('the colour choice is remembered, and light without one', () => {
    const kept = new Map<string, string>(), store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }), broken = () => { throw new Error('no storage'); };
    expect(savedColours(store)).toBe('light'); saveColours(store, 'dark'); expect(savedColours(store)).toBe('dark'); saveColours(store, 'light'); expect(savedColours(store)).toBe('light');
    expect(savedColours(broken)).toBe('light'); expect(() => saveColours(broken, 'dark')).not.toThrow();
    expect(client()).toContain('setTheme(savedColours(() => localStorage))'); expect(client()).toContain('saveColours(() => localStorage, c)');
  });
  it('links to the ad section look like links, and the notice says which jobs are missing', () => {
    for (const f of ['app/console/overview.tsx', 'app/console/shops.tsx']) { expect(src(f)).toContain('className="sl-link" href="#ads"'); expect(src(f)).not.toContain('<a href="#ads"'); }
    const line = 'your score, how it changes over time, and which jobs on your listing are still to be done (for example, services not listed or reviews without a reply)';
    for (const doc of [STELLAR_PRIVACY, STELLAR_TERMS]) expect(doc.sections.some((s) => s.list?.includes(line))).toBe(true);
    for (const f of ['privacy', 'terms']) expect(src(`stellar-site/${f}/index.html`)).toContain(`<li>${line}</li>`);
  });
});
