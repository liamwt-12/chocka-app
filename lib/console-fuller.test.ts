import { describe, it, expect, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { rolloutStrip, notJoinedCalls, whatHappened, listingEvents, shopLabels, type RolloutEvent } from './console-rollout';
import { fourWeeks, sumOver, monthByMonth, wholeMonths, firstRankable, loadMonthByMonth } from './console-figures';
import { loadConsoleData } from './console-data';
import { DAILY_METRICS, addDaysIso, type MetricRow } from './metrics';
import { buildNetworkSummary } from './network-summary';
import { consoleSummaryEmail } from './console-summary';
import { STELLAR_PRIVACY, STELLAR_TERMS } from './stellar-legal';
import Overview, { acrossShops, leftOut, noTotal, startNote } from '../app/console/overview';
import ConsoleClient from '../app/console/console-client';

// The whole console page, drawn without a browser: its first empty state (the data) starts filled in. Off unless a test sets it.
const given: { data: any } = { data: null };
vi.mock('react', async (orig) => { const real = await orig<typeof import('react')>(); return { ...real, useState: (first: any) => { if (first === null && given.data) { const d = given.data; given.data = null; return real.useState(d); } return real.useState(first); } }; });
const wholePage = (data: any, view: 'console' | 'summary') => { given.data = data; try { return text(renderToStaticMarkup(h(ConsoleClient, { view })).replace(/&#x27;/g, "'")); } finally { given.data = null; } };

const NOW = new Date('2026-12-23T10:00:00Z'); // four weeks: 21 Nov to 18 Dec 2026; last year: 22 Nov to 19 Dec 2025
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const rowsFor = (from: string, to: string, value: number): MetricRow[] => { const out: MetricRow[] = []; for (let d = from; d <= to; d = addDaysIso(d, 1)) for (const metric of DAILY_METRICS) out.push({ date: d, metric, value }); return out; };
const ALL = rowsFor('2025-06-29', '2026-12-21', 1);

// ── the whole console over a small made-up database that applies its filters ──
function db(tables: Record<string, any[]>, fail: string[] = []) {
  const asked: string[] = [];
  // The database's own adding up (metric_period_sums), by the same rule.
  const rpc = async (_: string, { p_periods }: any) => fail.includes('daily_metrics') ? { data: null, error: { message: 'down' } }
    : { data: p_periods.map(([id, from, to]: string[]) => { const s = sumOver((tables.daily_metrics || []).filter((r) => r.profile_id === id))(from, to); return [s.days, s.views, s.calls, s.directions, s.websiteClicks]; }), error: null };
  return { asked, rpc, from(t: string) {
    const tests: Array<(r: any) => boolean> = []; let range: [number, number] | null = null; let cols = '';
    const get = (r: any, c: string) => c.split('.').reduce((x: any, k) => x?.[k], r);
    const q: any = {
      select: (c: string) => { cols = c; asked.push(`${t}: ${c}`); return q; },
      eq: (c: string, v: any) => { tests.push((r) => get(r, c) === v); return q; }, neq: (c: string, v: any) => { tests.push((r) => get(r, c) !== v); return q; },
      in: (c: string, v: any[]) => { tests.push((r) => v.includes(get(r, c))); return q; }, is: (c: string, v: any) => { tests.push((r) => (get(r, c) ?? null) === v); return q; },
      not: (c: string, _o: string, v: any) => { tests.push((r) => (get(r, c) ?? null) !== v); return q; },
      gte: (c: string, v: any) => { tests.push((r) => get(r, c) >= v); return q; }, lte: (c: string, v: any) => { tests.push((r) => get(r, c) <= v); return q; },
      order: () => q, limit: () => q, range: (a: number, b: number) => { range = [a, b]; return q; },
      then: (ok: any, bad: any) => {
        if (fail.some((f) => (f.includes(':') ? `${t}: ${cols}`.includes(f.split(':')[1]) && t === f.split(':')[0] : t === f))) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok, bad);
        const got = (tables[t] || []).filter((r) => tests.every((x) => x(r)));
        return Promise.resolve({ data: range ? got.slice(range[0], range[1] + 1) : got, error: null }).then(ok, bad);
      },
    };
    return q;
  } };
}
const shopRow = (id: string, name: string, o: any = {}) => ({ id, tenant_id: 't', name, town: 'Town', user_id: null, connection_status: null, list_status: 'on', exclude_from_count: false, ...o });
const invite = (r: string, created_at: string, o: any = {}) => ({ id: `i-${r}`, retailer_id: r, status: 'pending', created_at, expires_at: '2027-01-20T00:00:00Z', opened_at: null, accepted_at: null, ...o });
const user = (id: string, p: string, score: number | null) => ({ id, token_status: 'valid', google_refresh_token: 'v1.x', auto_post_enabled: true, profiles: [{ id: p, created_at: '2026-12-22T09:00:00Z', audit_score: score, google_location_name: 'locations/1', reviews_read: 12, reviews_answered: 2 }] });
/** The estate as it stands: two connected, one that tried with the wrong account, two links not opened, two with no link, one test shop. */
const estate = (): Record<string, any[]> => ({
  retailers: [
    shopRow('a', 'Alder Floors', { user_id: 'ua', connection_status: 'connected' }), shopRow('b', 'Birch Floors', { user_id: 'ub', connection_status: 'connected' }),
    shopRow('c', 'Cedar Floors', { connection_status: 'no_access', connect_issue: 'no_listing', connect_issue_at: '2026-12-18T12:00:00Z' }),
    shopRow('d', 'Dogwood Floors'), shopRow('e', 'Elm Floors'), shopRow('f', 'Fir Floors'), shopRow('g', 'Gorse Floors'), shopRow('z', 'Test Shop', { exclude_from_count: true }),
  ],
  retailer_invites: [
    invite('a', '2026-12-17T12:00:00Z', { opened_at: '2026-12-18T09:00:00Z' }), invite('b', '2026-12-17T12:00:00Z', { opened_at: '2026-12-22T08:00:00Z' }), invite('c', '2026-12-17T12:00:00Z', { opened_at: '2026-12-18T11:00:00Z' }),
    invite('d', '2026-12-17T12:00:00Z'), invite('e', '2026-12-09T12:00:00Z'), invite('z', '2026-12-20T12:00:00Z'),
  ],
  users: [user('ua', 'pa', 55), user('ub', 'pb', 64)],
  shop_reps: [{ retailer_id: 'c', rep_name: 'Rep Three' }, { retailer_id: 'e', rep_name: 'Rep Five' }],
  score_snapshots: [{ profile_id: 'pb', tenant_id: 't', measured_at: '2026-12-22T09:30:00Z', total: 64 }, { profile_id: 'pa', tenant_id: 't', measured_at: '2026-12-23T09:00:00Z', total: 55 }, { profile_id: 'pa', tenant_id: 't', measured_at: '2026-12-23T09:40:00Z', total: 56 }],
  scheduled_posts: [{ id: '1', profile_id: 'pa', status: 'awaiting_approval', approved_at: null, content: 'SECRET WORDS' }, { id: '2', profile_id: 'pb', status: 'awaiting_approval', approved_at: null, content: 'SECRET WORDS' }],
  change_log: [{ id: '1', profile_id: 'pa', status: 'applied', source: 'fix', reverted_at: null, action: 'update_location', target: 'specialHours', created_at: '2026-12-22T15:00:00Z' }],
  daily_metrics: ['pa', 'pb'].flatMap((p) => ALL.map((r) => ({ ...r, profile_id: p }))),
});
const load = (t = estate(), fail: string[] = [], now = NOW) => loadConsoleData(db(t, fail), 't', now);
const page = (data: any, months: any = null) => renderToStaticMarkup(h(Overview, { data, months })).replace(/&#x27;/g, "'");
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('how far the shops have got', () => {
  it('counts shops at each step, never test shops, and says "made", never "sent"', async () => {
    const d = await load();
    expect(d.rollout.map((s) => [s.label, s.count])).toEqual([['On the list', 7], ['Links made', 5], ['Opened', 3], ['Connected', 2], ['First score', 2], ['First post approved', 0]]);
    expect(d.rollout[5].note).toBe('2 waiting for the shop');
    expect(page(d)).not.toMatch(/\bsent\b/i);
    expect(src('app/console/overview.tsx') + src('lib/console-rollout.ts').replace(/\/\*\*[\s\S]*?\*\//g, '')).not.toMatch(/links? sent|sent links?/i);
  });
  it('an approved post counts once the shop says yes, and that shop is no longer "waiting"', async () => {
    const t = estate(); Object.assign(t.scheduled_posts[0], { approved_at: '2026-12-23T08:00:00Z', status: 'pending_approval' });
    t.scheduled_posts.push({ id: '3', profile_id: 'pa', status: 'awaiting_approval', approved_at: null });
    const d = await load(t);
    expect([d.rollout[5].count, d.rollout[5].note]).toEqual([1, '1 waiting for the shop']);
    expect(d.week.days[0].lines.map((l) => l.text)).toContain('1 shop approved its first post');
  });
  it('posts that could not be read are "n/a", not nought', async () => {
    const d = await load(estate(), ['scheduled_posts']);
    expect(d.rollout[5]).toMatchObject({ count: null, note: null });
    expect(page(d)).toContain('n/a');
    expect(rolloutStrip([])[5].count).toBe(0);
  });
});

describe('who needs a call', () => {
  it('has the shop that tried and could not, and the links nobody opened, with the rep and what to say', async () => {
    const d = await load();
    expect(d.needsCall.map((c) => [c.name, c.group])).toEqual([['Alder Floors', 'connected'], ['Birch Floors', 'connected'], ['Cedar Floors', 'tried'], ['Dogwood Floors', 'not_opened'], ['Elm Floors', 'not_opened']]);
    const cedar = d.needsCall[2];
    expect(cedar.rep).toBe('Rep Three');
    expect(cedar.reasons[0]).toMatch(/Google account that does not look after any shop on Google Maps\. That was 4 days ago/);
    expect(cedar.say).toMatch(/Ask who set the shop up on Google Maps/);
    expect(d.needsCall[4].reasons[0]).toBe('Link made 13 days ago. It has not been opened');
    const t = text(page(d));
    for (const s of ['Tried to connect and could not', 'Link not used', '2 shops have no link yet.', '(rep: Rep Five)']) expect(t).toContain(s);
    expect(t).not.toMatch(/Gorse|Fir Floors|Test Shop/);
  });
  it('never names a button only an operator has', () => {
    const base = { retailerId: 'x', name: 'X', town: null, rep: null, linkMade: true, linkOpened: false, participating: false, scoreAtActivation: null, firstPostApprovedAt: null, postWaiting: false, needsHelp: true, since: null, connectIssue: null, linkStage: null, statusNote: { why: 'Why.', action: 'Press Reset connection.' } };
    for (const statusKey of ['no_listing_chosen', 'not_opened', 'link_expired', 'bounced']) { const [c] = notJoinedCalls([{ ...base, statusKey }]); expect(c.say).not.toMatch(/press/i); }
    for (const statusKey of ['not_invited', 'live']) expect(notJoinedCalls([{ ...base, statusKey }])).toEqual([]);
    expect(notJoinedCalls([{ ...base, statusKey: 'not_opened', needsHelp: false }])).toEqual([]);
    expect(notJoinedCalls([{ ...base, statusKey: 'no_listing', participating: true }])).toEqual([]);
  });
  it('a shop that signed in with the wrong account is listed once', async () => {
    const t = estate(); Object.assign(t.retailers[2], { user_id: 'uc', connection_status: 'check_listing', connect_issue: null });
    t.users.push({ id: 'uc', token_status: 'invalid', profiles: [] });
    const d = await load(t);
    expect(d.needsCall.filter((c) => c.name === 'Cedar Floors').map((c) => c.group)).toEqual(['tried']);
  });
});

describe('who needs a call: every shop with a link that has stopped', () => {
  const call = async (change: (t: any) => void, now = NOW) => { const t = estate(); change(t); const d = await load(t, [], now); return { d, t: text(page(d)), of: (n: string) => d.needsCall.filter((c) => c.name.startsWith(n)) }; };
  it('opened the link and stopped: on the list from day three, with what to say', async () => {
    const opened = (at: string) => call((t) => { t.retailer_invites[3].opened_at = at; });
    const three = await opened('2026-12-20T09:00:00Z');
    expect(three.of('Dogwood')).toMatchObject([{ group: 'opened', reasons: ['Opened the invitation 3 days ago and has not pressed "Connect"'], say: expect.stringMatching(/two minutes/) }]);
    expect(three.t).toContain('Opened the link and stopped');
    expect((await opened('2026-12-21T09:00:00Z')).of('Dogwood')).toEqual([]);
  });
  it('invitation not delivered: straight away, with no operator button and never "sent"', async () => {
    const x = await call((t) => { t.retailers[3].invite_bounced_at = '2026-12-23T08:00:00Z'; });
    expect(x.of('Dogwood')).toMatchObject([{ group: 'bounced', reasons: ['The invitation bounced or went to the wrong person. We were told on 23 December'] }]);
    expect(x.t).toContain('Invitation not delivered'); expect(x.t).not.toMatch(/press Delivered|press New|\bsent\b/i);
  });
  it('one such shop is never "Nobody right now"', async () => {
    const x = await call((t) => { t.retailers = [t.retailers[3]]; t.retailer_invites = [invite('d', '2026-12-17T12:00:00Z', { opened_at: '2026-12-18T09:00:00Z' })]; });
    expect(x.d.needsCall).toHaveLength(1); expect(x.t).not.toContain('Nobody right now');
  });
  it('a shop that tried and could not keeps its reason when the link runs out', async () => {
    const later = new Date('2027-01-22T10:00:00Z');
    const x = await call(() => {}, later);
    const [cedar] = x.of('Cedar');
    expect(cedar.group).toBe('tried');
    expect(cedar.reasons).toEqual(['Signed in with a Google account that does not look after any shop on Google Maps. The link then ran out on 20 January']);
    expect(cedar.say).toMatch(/^Ask Stellar Local for a new link\. Then ask the shop who set it up on Google Maps\. That person should open the new link/);
    for (const issue of ['cancelled', 'unticked', 'no_listing', 'wrong_account', 'google_error']) {
      const [c] = (await call((t) => { t.retailers[2].connect_issue = issue; }, later)).of('Cedar');
      expect(c.group).toBe('tried'); expect(c.say).toContain('open the new link'); expect(c.say).toMatch(/new link\. Then (ring|ask) the shop/); expect(c.say).not.toMatch(/same link|\bthem\b|\bthey\b|undefined/i);
    }
    // One that never tried is still "not used".
    expect(x.of('Dogwood')).toMatchObject([{ group: 'not_opened', reasons: ['The link ran out on 20 January without being used'] }]);
  });
  it('one that pressed Connect, or only opened it, keeps that too when the link runs out', async () => {
    const at = (o: any) => call((t) => { Object.assign(t.retailer_invites[3], o); }, new Date('2027-01-22T10:00:00Z'));
    expect((await at({ opened_at: '2026-12-18T09:00:00Z', accepted_at: '2026-12-18T09:05:00Z' })).of('Dogwood')[0]).toMatchObject({ group: 'tried', reasons: [expect.stringMatching(/did not come back from Google\. The link then ran out on 20 January/)], say: expect.stringMatching(/new link\. Then ask the shop where it got stuck/) });
    expect((await at({ opened_at: '2026-12-18T09:00:00Z' })).of('Dogwood')[0]).toMatchObject({ group: 'opened', reasons: [expect.stringMatching(/^Opened the link and did not press "Connect"\. The link then ran out/)], say: expect.stringMatching(/new link\. Then ring the shop/) });
  });
  it('the order is by what went wrong, connected shops first', async () => {
    const x = await call((t) => { t.retailer_invites[3].opened_at = '2026-12-18T09:00:00Z'; t.retailers[5].invite_bounced_at = '2026-12-20T09:00:00Z'; t.retailer_invites.push(invite('f', '2026-12-17T12:00:00Z')); });
    expect(x.d.needsCall.map((c) => c.group)).toEqual(['connected', 'connected', 'tried', 'bounced', 'opened', 'not_opened']);
  });
});

describe('when the links could not be read', () => {
  it('says so: "n/a", no "no link yet", no "Nobody right now", and no "not invited"', async () => {
    const d = await load(estate(), ['retailer_invites']);
    expect(d.linksKnown).toBe(false);
    expect(d.rollout.map((s) => s.count)).toEqual([7, null, null, 2, 2, 0]);
    const t = text(page({ ...d, needsCall: [] }));
    expect(t).toContain('The links could not be read just now, so shops that have not joined may be missing here.');
    expect(t).not.toMatch(/no link yet|Nobody right now/);
    expect(d.shops.map((s) => s.pilotState)).toEqual(['live', 'live', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown']);
    expect(d.summary.shops).toMatchObject({ invited: null, notInvited: null });
    const mail = consoleSummaryEmail(d, { consoleUrl: 'https://x.example', logoUrl: 'https://x.example/l.png' }).text;
    expect(mail).toContain('the links could not be read'); expect(mail).toContain('shops that have not joined may be missing');
  });
  it('the rest of the page says so too: the folded list, "Link first opened", and "Shops not live yet"', async () => {
    const d = await load(estate(), ['retailer_invites']);
    const shops = wholePage(d, 'console');
    const row = shops.slice(shops.indexOf('Link first opened')).split('Alder Floors')[1].split('Birch Floors')[0];
    expect(shops).toContain('5 shops have not joined (their links could not be read just now)'); expect(shops).not.toContain('no link yet');
    expect(row).toContain('n/a');
    const sum = wholePage(d, 'summary');
    expect(sum).toContain('Shops with a link, not live yet: n/a'); expect(sum).toContain('so shops that have not joined cannot be counted.');
    expect(sum).not.toContain('These are only the ones we know about');
    // One that signed in with no listing is known without the links: listed, and still no count.
    const t = estate(); Object.assign(t.retailers[2], { user_id: 'uc' }); t.users.push({ id: 'uc', token_status: 'valid', profiles: [] });
    expect(wholePage(await load(t, ['retailer_invites']), 'summary')).toMatch(/Shops with a link, not live yet: n\/a Signed in, no listing 1 .*These are only the ones we know about\./);
  });
  it('and when they can, the page has its counts and dates', async () => {
    const d = await load(), shops = wholePage(d, 'console'), sum = wholePage(d, 'summary');
    expect(shops).toContain('2 shops have no link yet'); expect(shops).toContain('18 Dec'); expect(shops).not.toContain('could not be read');
    expect(sum).toContain('Shops with a link, not live yet: 3'); expect(sum).not.toContain('could not be read');
  });
  it('when they can be read, none of that is said', async () => {
    const d = await load();
    expect(d.linksKnown).toBe(true); expect(text(page(d))).not.toContain('could not be read');
    expect(text(page({ ...d, needsCall: [] }))).toContain('Nobody right now.');
  });
  it('a failed read of the links alone, or of the scores alone, is said in "What happened this week"', async () => {
    for (const f of ['retailer_invites', 'score_snapshots', 'change_log', 'review_replies', 'scheduled_posts']) expect((await load(estate(), [f])).week.partial).toBe(true);
    expect((await load()).week.partial).toBe(false);
  });
});

describe('two shops with the same name', () => {
  it('are two shops, told apart by town, in every line', async () => {
    const t = estate(); Object.assign(t.retailers[0], { town: 'Leeds' }); Object.assign(t.retailers[1], { name: 'ALDER FLOORS', town: 'York' });
    const d = await load(t);
    const lines = d.week.days.find((x) => x.label === '22 December')!.lines;
    expect(lines.find((l) => /connected/.test(l.text))).toEqual({ kind: 'connected', text: '2 shops connected', names: 'Alder Floors in Leeds, ALDER FLOORS in York' });
    expect(lines.find((l) => /first score/.test(l.text))!.names).toBe('ALDER FLOORS in York (64)');
  });
  it('are still two when we hold no town, and a name used once has no town added', () => {
    const e = (shopId: string): RolloutEvent => ({ at: '2026-12-22T10:00:00Z', kind: 'connected', shopId, name: 'A' });
    expect(whatHappened([e('1'), e('2'), e('2')], NOW).days[0].lines[0]).toEqual({ kind: 'connected', text: '2 shops connected', names: 'A, A' });
    const s = (retailerId: string, name: string, town: string | null) => ({ retailerId, name, town });
    expect(Array.from(shopLabels([s('1', 'A', 'Leeds'), s('2', 'A', null), s('3', 'B', 'York')]).values())).toEqual(['A in Leeds', 'A', 'B']);
  });
});

describe('the Monthly summary agrees with the Shops tab', () => {
  const without = (p: string, gone: (r: any) => boolean) => { const t = estate(); t.daily_metrics = t.daily_metrics.filter((r: any) => !(r.profile_id === p && gone(r))); return t; };
  it('a full month is every day: one day, or one figure of one day, missing leaves the shop out of both', async () => {
    for (const gone of [(r: any) => r.date === '2026-11-10', (r: any) => r.date === '2026-11-10' && r.metric === 'CALL_CLICKS']) {
      const t = without('pb', gone);
      const s = (await load(t)).summary, m = await loadMonthByMonth(db(t), 't', NOW);
      expect(s.totals.shopsCounted).toBe(1); expect(m.shops).toBe(1);
      expect(s.totals.lines.find((l) => /Calls/.test(l.label))!.thisMonth).toBe(m.months[0].calls);
      expect(s.totals.note).toMatch(/^Across the 1 connected shop with a full month of figures\./);
    }
    const s = (await load()).summary; expect([s.totals.shopsCounted, s.totals.shopsCompared, s.totals.lines[1].thisMonth, s.totals.lines[1].before]).toEqual([2, 2, 60, 60]);
  });
  it('last year must be whole too', async () => {
    const s = (await load(without('pb', (r) => r.date === '2025-11-10'))).summary;
    expect([s.totals.shopsCounted, s.totals.shopsCompared, s.totals.basis]).toEqual([2, 1, 'last_year']);
  });
  it('neither gives a month Google has not finished', async () => {
    const early = new Date('2026-12-04T10:00:00Z');
    const s = (await load(estate(), [], early)).summary;
    expect(s.totals).toMatchObject({ lines: [], shopsCounted: 0 }); expect(s.totals.note).toContain('last few days of November 2026 are not all in yet');
    expect((await loadMonthByMonth(db(estate()), 't', early)).months[0].month).toBe('2026-10');
  });
  it('says the month is from before the shops joined, from the dates we hold', async () => {
    expect((await load()).summary.totals.note).toContain('November 2026 is from before they joined, so it shows where they started.');
  });
});

describe('when Google figures could not be read', () => {
  /** The figures of these shops fail; everything else reads. */
  const failing = async (...ids: string[]) => {
    const good = db(estate());
    const flaky = { from: (t: string) => { const q = good.from(t); if (t !== 'daily_metrics') return q; const eq = q.eq; let bad = false; q.eq = (c: string, v: any) => { if (c === 'profile_id' && ids.includes(v)) bad = true; return eq(c, v); }; const then = q.then; q.then = (ok: any, no: any) => (bad ? Promise.resolve({ data: null, error: { message: 'down' } }).then(ok, no) : then(ok, no)); return q; } };
    const d = await loadConsoleData(flaky, 't', NOW); return { d, t: text(page(d)) };
  };
  it('one shop: left out for the right reason, on both tabs', async () => {
    const { d, t } = await failing('pb');
    expect([d.figuresUnread, d.starting!.unread, d.starting!.shops]).toEqual([1, 1, 1]);
    expect(t).toContain('1 is left out, because its figures could not be read just now.'); expect(t).not.toContain('we do not hold every day');
    expect(d.summary.totals.note).toContain("Google's figures for 1 connected shop could not be read just now, so it is not in this total.");
    expect(d.summary.improvement).toMatchObject({ unread: 1, tooEarly: 1 });
  });
  it('every shop: the section says so, and the summary does not say "no full month yet"', async () => {
    const { d, t } = await failing('pa', 'pb');
    expect(d.starting).toBeNull();
    expect(t).toContain("The latest four weeks Google's figures could not be read just now, so there is no total here.");
    expect(d.summary.totals.note).toBe("Google's figures could not be read just now, so there is no total.");
  });
  it('no total because one is unreadable and another has a gap: both reasons, and no promise that a refresh mends it', async () => {
    expect(noTotal(1, 2)).toBe('There is no total here. The figures for 1 of the 2 connected shops could not be read just now, and for the other we do not hold every day of these weeks.');
    expect(noTotal(2, 5)).toContain('for the other 3 we do not hold every day');
    expect(noTotal(2, 2)).toMatch(/could not be read just now, so there is no total here\. Refresh/);
    const { d } = await failing('pb');
    const t = text(page({ ...d, starting: null })); expect(t).toContain(noTotal(1, 2)); expect(t).not.toContain('Refresh the page');
  });
  it('one unreadable and one with a gap are given their own reasons', () => {
    expect(leftOut(1, 3, 'these weeks', 1)).toBe(' 1 is left out, because we do not hold every day of these weeks. 1 is left out, because its figures could not be read just now.');
    expect(leftOut(1, 3, 'these weeks', 2)).toBe(' 2 are left out, because their figures could not be read just now.');
    expect(leftOut(3, 3, 'these weeks')).toBe('');
    const n = (months: any[], figures: number) => buildNetworkSummary([], { ranked: [] }, months, { label: 'November 2026', days: 30, daysBefore: 31, complete: true }, [], NOW, { figures }).totals.note;
    const thin: any = { retailerId: 'x', thisMonth: { views: 1, calls: 1, websiteClicks: 1, directions: 1, daysWithData: 29 }, lastMonth: { daysWithData: 0 } };
    expect(n([thin], 1)).toMatch(/^No shop we could read has a full month of figures yet\. Google's figures for 1 connected shop could not be read/);
    expect(n([thin], 0)).toMatch(/^No shop has a full month of figures yet\.$/);
  });
  it('the ranking message gives that reason too', () => {
    const c = src('app/console/console-client.tsx');
    expect(c).toContain("unread > 0 && unread === connected ? 'Google\\'s figures could not be read just now, so no shop can be ranked.");
  });
});

describe('what happened this week', () => {
  it('gives types, dates and shop names, newest day first', async () => {
    const d = await load();
    expect(d.week.days.map((x) => [x.label, x.lines.map((l) => `${l.text}: ${l.names}`)])).toEqual([
      ['23 December', ['1 first score: Alder Floors (55)']],
      ['22 December', ['1 shop opened its link: Birch Floors', '2 shops connected: Alder Floors, Birch Floors', '1 first score: Birch Floors (64)', '1 listing updated: Alder Floors (holiday hours)']],
      ['18 December', ['2 shops opened their links: Alder Floors, Cedar Floors', '1 shop tried to connect and could not: Cedar Floors (the Google account had no shop listing)']],
      ['17 December', ['4 links made: Alder Floors, Birch Floors, Cedar Floors, Dogwood Floors']],
    ]);
    expect(JSON.stringify(d)).not.toContain('SECRET WORDS');
  });
  it('a shop that connected in the end is not also shown as one that could not', async () => {
    const t = estate(); Object.assign(t.retailers[0], { connect_issue: 'cancelled', connect_issue_at: '2026-12-19T09:00:00Z' });
    expect(JSON.stringify((await load(t)).week)).not.toContain('pressed Cancel');
  });
  it('never asks for the words of a post, review or reply', async () => {
    const x = db(estate()); await loadConsoleData(x, 't', NOW);
    for (const q of x.asked.filter((a) => /^(scheduled_posts|review_replies|change_log)/.test(a))) expect(q).not.toMatch(/content|text|comment|body|before|after|\*/);
  });
  it('on a quiet week it says so, with the last thing and its date', async () => {
    const d = await load(estate(), [], new Date('2027-01-03T10:00:00Z'));
    expect(d.week.days).toEqual([]);
    expect(text(page(d))).toContain('Nothing new. The last thing was on 23 December: 1 first score : Alder Floors (55).');
  });
  it('looks back 30 days and no further, and never claims a quiet week when something could not be read', () => {
    const e = (at: string): RolloutEvent => ({ at, kind: 'post', shopId: 'a', name: 'A' });
    expect(whatHappened([e('2026-11-20T10:00:00Z'), e('2026-12-24T10:00:00Z')], NOW)).toEqual({ days: [], counts: {}, last: null, partial: false });
    expect(whatHappened([e('2026-12-16T10:00:00Z')], NOW).days).toHaveLength(1);
    expect(whatHappened([e('2026-12-16T09:59:59Z')], NOW)).toMatchObject({ days: [], last: { label: '16 December' } });
  });
  it('a failed read is said, in place of "nothing new"', async () => {
    const d = await load(estate(), ['change_log', 'retailer_invites'], new Date('2027-01-03T10:00:00Z'));
    expect(d.week.partial).toBe(true);
    const t = text(page(d));
    expect(t).toContain('Some of this could not be read just now'); expect(t).not.toContain('Nothing new');
  });
  it('dates are London dates, long lists are cut short, and a shop is named once', () => {
    const w = whatHappened(Array.from({ length: 9 }, (_, i) => ({ at: '2026-12-20T10:00:00Z', kind: 'link_made' as const, shopId: `s${i}`, name: `S${i}` })), NOW);
    expect(w.days[0].lines[0]).toEqual({ kind: 'link_made', text: '9 links made', names: 'S0, S1, S2, S3, S4, S5 and 3 more' });
    expect(whatHappened([{ at: '2026-07-01T23:30:00Z', kind: 'connected', shopId: 'a', name: 'A' }], new Date('2026-07-03T10:00:00Z')).days[0].label).toBe('2 July');
    const two = listingEvents({ shopId: 'a', name: 'A' }, [{ action: 'update_location', target: 'regularHours,profile', created_at: '2026-12-20T10:00:00Z' }, { action: 'add_media', target: null, created_at: '2026-12-20T11:00:00Z' }]);
    expect(whatHappened(two, NOW).days[0].lines).toEqual([{ kind: 'listing', text: '1 listing updated', names: 'A (photo, opening hours, description)' }]);
  });
});

describe('where these shops started', () => {
  const S = (joinedOn: string, rows: MetricRow[] | null = ALL) => ({ joinedOn, rows });
  it('adds up the connected shops with no minimum, against the same weeks last year', async () => {
    const d = await load();
    expect(d.starting).toEqual({ from: '2026-11-21', to: '2026-12-18', lastYearFrom: '2025-11-22', lastYearTo: '2025-12-19', shops: 2, connected: 2, unread: 0, total: { views: 224, calls: 56, directions: 56, websiteClicks: 56 }, compared: { shops: 2, now: { views: 224, calls: 56, directions: 56, websiteClicks: 56 }, lastYear: { views: 224, calls: 56, directions: 56, websiteClicks: 56 } }, joinedAfter: 2, joinedDuring: 0 });
    const t = text(page(d));
    expect(t).toContain('Where these shops started These weeks are from before the shops joined. 21 November to 18 December 2026, across the 2 connected shops, against the same four weeks last year (22 November to 19 December 2025).');
    expect(t).not.toMatch(/network/i); expect(t).not.toContain('%');
  });
  it('a shop with one missing day is left out and said to be, never added in short', () => {
    const f = fourWeeks([S('2026-12-22'), S('2026-12-22', ALL.filter((r) => !(r.date === '2026-12-01' && r.metric === 'CALL_CLICKS'))), S('2026-12-22', null)], NOW)!;
    expect([f.shops, f.connected, f.total.calls]).toEqual([1, 3, 28]);
    expect(acrossShops(1, 3)).toBe('across 1 of the 3 connected shops');
    expect(fourWeeks([S('2026-12-22', null)], NOW)).toBeNull();
    expect(fourWeeks([], NOW)).toBeNull();
  });
  it('last year is across the same shops only, and noughts from before a listing existed are not last year', async () => {
    const fresh = [...rowsFor('2025-06-29', '2026-05-31', 0), ...rowsFor('2026-06-01', '2026-12-21', 1)];
    const f = fourWeeks([S('2026-12-22'), S('2026-12-22', fresh)], NOW)!;
    expect(f.total.calls).toBe(56);
    expect(f.compared).toMatchObject({ shops: 1, now: { calls: 28 }, lastYear: { calls: 28 } });
    expect(fourWeeks([S('2026-12-22', fresh)], NOW)!.compared).toBeNull();
    // One day short last year: not compared, because it would read as growth.
    expect(fourWeeks([S('2026-12-22', ALL.filter((r) => !(r.date === '2025-12-01' && r.metric === 'CALL_CLICKS')))], NOW)!.compared).toBeNull();
    const d = await load(); const t = text(page({ ...d, starting: f }));
    expect(t).toContain("28 against 28 last year, for the 1 with last year's figures");
  });
  it('says whose weeks they are until every shop has been with us for all four', () => {
    const note = (...j: string[]) => startNote(fourWeeks(j.map((x) => S(x)), NOW)!);
    expect(note('2026-12-19')).toBe('These weeks are from before the shop joined.');
    expect(note('2026-12-18')).toBe('Some of these days are from before the shops joined.');
    expect(note('2026-11-22', '2026-12-22')).toBe('Some of these days are from before the shops joined.');
    expect(note('2026-11-21', '2026-12-22')).toMatch(/^1 of these shops joined during or after these weeks/);
    expect(note('2026-11-21', '2026-06-01')).toBeNull();
  });
  it('the heading changes only then', async () => {
    const d = await load();
    expect(page({ ...d, starting: { ...d.starting!, joinedAfter: 0 } })).toContain('The latest four weeks');
    expect(text(page({ ...d, starting: null }))).toContain('The latest four weeks There is no total here. We do not hold every day of these weeks for any connected shop yet.');
    expect(noTotal(0, 0)).toBe('No shop is connected yet. This fills when the first one is.'); expect(noTotal(0, 2)).not.toMatch(/Refresh|could not be read/);
  });
  it('what a shop could reach comes from its latest score, not its first', async () => {
    const t = estate(), p = t.users[0].profiles[0], checks = (services: number) => [{ key: 'services', score: services, max: 12, detail: '' }, { key: 'photos', score: 50, max: 88, detail: '' }];
    Object.assign(p, { audit_score: 50, audit_score_after: 54 });
    t.score_snapshots = [{ profile_id: p.id, tenant_id: 't', measured_at: '2026-12-23T08:00:00Z', total: 54, checks: checks(4) }, { profile_id: p.id, tenant_id: 't', measured_at: '2026-12-22T08:00:00Z', total: 50, checks: checks(0) }];
    const d = await load(t), reach = d.shops.filter((s) => s.reach).map((s) => s.reach);
    expect(reach).toEqual([{ score: 62, measuredOn: '2026-12-23', replyPoints: 0, gains: [{ key: 'services', label: 'Services listed', points: 8 }] }]);
    expect(JSON.stringify(d)).not.toContain('"checks"');
  });
  it('every score is read, past the 1,000 the database gives in one answer, or none', async () => {
    const t = estate(), pa = t.users[0].profiles[0], at = (i: number) => new Date(Date.parse('2026-12-23T08:00:00Z') - i * 3_600_000).toISOString();
    Object.assign(pa, { audit_score: 50, audit_score_after: null });
    const checks = [{ key: 'services', score: 0, max: 12, detail: '' }, { key: 'photos', score: 50, max: 88, detail: '' }];
    t.score_snapshots = [...Array.from({ length: 1176 }, (_, i) => ({ profile_id: 'someone', tenant_id: 't', measured_at: at(i), total: 40, checks: [] })), { profile_id: pa.id, tenant_id: 't', measured_at: at(1200), total: 50, checks }];
    const d = await load(t); expect(d.shops.filter((s) => s.reach).map((s) => s.reach!.score)).toEqual([62]);
    const capped = db(t); let pages = 0; const from = capped.from;
    capped.from = (name: string) => { const q = from(name); if (name === 'score_snapshots') { const then = q.then; q.then = (ok: any, bad: any) => (++pages === 2 ? Promise.resolve({ data: null, error: { message: 'down' } }).then(ok, bad) : then(ok, bad)); } return q; };
    const half = await loadConsoleData(capped, 't', NOW); expect(pages).toBe(2); expect(half.shops.some((s) => s.reach)).toBe(false); expect(half.trend.every((m: any) => !m.shops)).toBe(true); expect(half.week.partial).toBe(true);
  });
  it('arrows are grey until every shop counted was with us for all of the weeks, on every page', async () => {
    const since = (...on: string[]) => { const t = estate(); t.users.forEach((u: any, i: number) => { u.profiles[0].created_at = `${on[i] ?? on[0]}T09:00:00Z`; }); return load(t); };
    const blue = (d: any) => [page(d).includes('cv-arrow--settled'), d.summary.totals.settled, d.shops.filter((x: any) => x.weeks?.settled).length];
    expect(blue(await since('2026-12-22'))).toEqual([false, false, 0]);
    expect(blue(await since('2026-05-05', '2026-12-10'))).toEqual([false, false, 1]);
    expect(blue(await since('2026-05-05'))).toEqual([true, true, 2]);
  });
});

describe('twelve months, month by month', () => {
  it('is every whole month all of them hold, newest first, the same shops in each', async () => {
    expect([wholeMonths(NOW)[0], wholeMonths(NOW).at(-1), wholeMonths(NOW).length]).toEqual(['2025-12', '2026-11', 12]);
    // On 4 December Google has not finished revising November.
    expect(wholeMonths(new Date('2026-12-04T10:00:00Z')).at(-1)).toBe('2026-10');
    expect(wholeMonths(new Date('2026-12-05T10:00:00Z')).at(-1)).toBe('2026-11');
    const m = await loadMonthByMonth(db(estate()), 't', NOW);
    expect([m.shops, m.connected, m.firstJoined, m.months.length]).toEqual([2, 2, '2026-12-22', 17]);
    expect(m.months[0]).toEqual({ month: '2026-11', label: 'November 2026', views: 240, calls: 60, directions: 60, websiteClicks: 60, lastYear: { views: 240, calls: 60, directions: 60, websiteClicks: 60 } });
    expect(m.months.at(-1)).toMatchObject({ month: '2025-07', calls: 62, lastYear: null });
    expect(m.months.filter((x) => x.lastYear).map((x) => x.month)).toEqual(['2026-11', '2026-10', '2026-09', '2026-08', '2026-07']);
    const t = text(page(await load(), m));
    expect(t).toContain('The latest 17 whole months, across the 2 connected shops, the same shops in every month. The first of them joined on 22 December 2026, so every month here is from before that.');
    expect(t).toContain('because there are more shops, not because of growth');
  });
  it('a shop with one day missing in any month is left out of every row', () => {
    const m = monthByMonth([{ retailerId: 'a', joinedOn: '2026-05-05', sum: sumOver(ALL) }, { retailerId: 'b', joinedOn: '2026-12-22', sum: sumOver(ALL.filter((r) => r.date !== '2026-03-31')) }], NOW);
    expect([m.shops, m.connected, m.firstJoined]).toEqual([1, 2, '2026-05-05']);
    expect(m.months.every((x) => x.calls <= 31)).toBe(true);
    const t = text(renderToStaticMarkup(h(Overview, { data: { rollout: [], needsCall: [], shops: [], linksKnown: true, week: { days: [], counts: {}, last: null, partial: false }, starting: null } as any, months: m })));
    expect(t).toContain('across 1 of the 2 connected shops'); expect(t).toContain('1 is left out, because we do not hold every day of these months.'); expect(t).toContain('Months from before a shop joined are included.');
    expect(monthByMonth([], NOW)).toEqual({ shops: 0, connected: 0, firstJoined: null, joins: [], months: [], ads: [], each: {}, today: '2026-12-23' });
  });
  it('skips test shops, shops off the list and shops with no listing, and a failed read is an error, not a short total', async () => {
    const t = estate(); Object.assign(t.retailers[7], { user_id: 'uz' }); t.users.push(user('uz', 'pz', 1));
    expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(2);
    t.retailers[1].list_status = 'off'; expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(1);
    t.users[0].profiles[0].google_location_name = null as any; expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(0);
    for (const f of ['retailers', 'users', 'daily_metrics']) await expect(loadMonthByMonth(db(estate(), [f]), 't', NOW)).rejects.toThrow();
  });
  it('while loading, when empty and when it fails, it says which', async () => {
    const d = await load(), none = { ...monthByMonth([], NOW) };
    expect(text(page(d, null))).toContain('Loading the months');
    expect(text(page(d, { ...none, connected: 2 }))).toContain('We do not hold twelve whole months for any connected shop yet, so there is no chart to draw.');
    expect(text(page(d, none))).toContain('Month by month No shop is connected yet.');
    expect(page(d, 'failed')).toContain('This could not be loaded just now');
  });
});

describe('nothing empty, nothing claimed', () => {
  const client = src('app/console/console-client.tsx');
  it('the first day anybody can be ranked: four full weeks and Google\'s delay after joining', async () => {
    expect(firstRankable('2026-12-22')).toBe('2027-01-23');
    expect((await load()).league.earliest).toBe('2027-01-23');
    const at = async (iso: string) => { const t = estate(); t.daily_metrics = ['pa', 'pb'].flatMap((p) => rowsFor('2025-12-01', '2027-01-31', 1).map((r) => ({ ...r, profile_id: p }))); return (await load(t, [], new Date(iso))).league; };
    expect((await at('2027-01-22T10:00:00Z')).ranked).toHaveLength(0);
    const on = await at('2027-01-23T10:00:00Z'); expect([on.ranked.length, on.earliest]).toEqual([2, null]);
    // One ranked and one that joined later: the table is there, so no "earliest".
    const t = estate(); t.users[1].profiles[0].created_at = '2027-01-10T09:00:00Z';
    t.daily_metrics = ['pa', 'pb'].flatMap((p) => rowsFor('2025-12-01', '2027-01-31', 1).map((r) => ({ ...r, profile_id: p })));
    const mixed = (await load(t, [], new Date('2027-01-25T10:00:00Z'))).league; expect([mixed.ranked.length, mixed.earliest]).toEqual([1, null]);
  });
  it('review requests keep the three-shop rule', () => { expect(src('lib/console-data.ts')).toContain('if (senders.length >= MIN_SHOPS_FOR_TOTALS)'); });
  it('empty sections and columns are left out, and shops with no link are folded away', () => {
    expect(client).toContain('{s.ads.shops.length > 0 && <section');
    expect(client).toContain('{trend.length > 0 && <section');
    expect(client).toMatch(/\{hasRegion && th\('Region', 'region'\)\}/);
    expect(client).toMatch(/\{hasAds && <><th scope="col">Ads from/);
    expect(client).toMatch(/\{noLink\.length > 0 && <details/);
    expect(client).not.toMatch(/shops worth a call|From invitation to live/);
  });
  it('Tarkett seeing how far joining has got is in the privacy notice, in the approved words', () => {
    const line = 'Before your shop joins, Tarkett can see how far joining has got: whether a link to join has been made for your shop, whether it has been opened and when, and, if someone tried to connect and could not, the reason (for example, that the Google account had no shop listing).';
    expect(STELLAR_PRIVACY.sections.find((s) => s.id === 'tarkett')!.after).toContain(line);
    expect(src('stellar-site/privacy/index.html')).toContain(line);
    expect(JSON.stringify(STELLAR_TERMS)).not.toContain(line);
  });
});
