import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { rolloutStrip, notJoinedCalls, whatHappened, listingEvents, type RolloutEvent } from './console-rollout';
import { fourWeeks, monthByMonth, wholeMonths, firstRankable, loadMonthByMonth } from './console-figures';
import { loadConsoleData } from './console-data';
import { DAILY_METRICS, addDaysIso, type MetricRow } from './metrics';
import { STELLAR_PRIVACY, STELLAR_TERMS } from './stellar-legal';
import Overview, { acrossShops, startNote } from '../app/console/overview';

const NOW = new Date('2026-12-23T10:00:00Z'); // four weeks: 21 Nov to 18 Dec 2026; last year: 22 Nov to 19 Dec 2025
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const rowsFor = (from: string, to: string, value: number): MetricRow[] => { const out: MetricRow[] = []; for (let d = from; d <= to; d = addDaysIso(d, 1)) for (const metric of DAILY_METRICS) out.push({ date: d, metric, value }); return out; };
const ALL = rowsFor('2025-06-29', '2026-12-21', 1);

// ── the whole console over a small made-up database that applies its filters ──
function db(tables: Record<string, any[]>, fail: string[] = []) {
  const asked: string[] = [];
  return { asked, from(t: string) {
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
    const base = { retailerId: 'x', name: 'X', town: null, rep: null, linkMade: true, linkOpened: false, participating: false, scoreAtActivation: null, firstPostApprovedAt: null, postWaiting: false, needsHelp: true, statusNote: { why: 'Why.', action: 'Press Reset connection.' } };
    for (const statusKey of ['no_listing_chosen', 'not_opened', 'link_expired']) { const [c] = notJoinedCalls([{ ...base, statusKey }]); expect(c.say).not.toMatch(/press/i); }
    for (const statusKey of ['bounced', 'opened', 'not_invited', 'live']) expect(notJoinedCalls([{ ...base, statusKey }])).toEqual([]);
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
    expect(text(page(d))).toContain('Nothing new in the last seven days. The last thing was on 23 December: 1 first score : Alder Floors (55).');
  });
  it('looks back 30 days and no further, and never claims a quiet week when something could not be read', () => {
    const e = (at: string): RolloutEvent => ({ at, kind: 'post', name: 'A' });
    expect(whatHappened([e('2026-11-20T10:00:00Z'), e('2026-12-24T10:00:00Z')], NOW)).toEqual({ days: [], last: null, partial: false });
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
    const w = whatHappened(Array.from({ length: 9 }, (_, i) => ({ at: '2026-12-20T10:00:00Z', kind: 'link_made' as const, name: `S${i}` })), NOW);
    expect(w.days[0].lines[0]).toEqual({ text: '9 links made', names: 'S0, S1, S2, S3, S4, S5 and 3 more' });
    expect(whatHappened([{ at: '2026-07-01T23:30:00Z', kind: 'connected', name: 'A' }], new Date('2026-07-03T10:00:00Z')).days[0].label).toBe('2 July');
    const two = listingEvents('A', [{ action: 'update_location', target: 'regularHours,profile', created_at: '2026-12-20T10:00:00Z' }, { action: 'add_media', target: null, created_at: '2026-12-20T11:00:00Z' }]);
    expect(whatHappened(two, NOW).days[0].lines).toEqual([{ text: '1 listing updated', names: 'A (photo, opening hours, description)' }]);
  });
});

describe('where these shops started', () => {
  const S = (joinedOn: string, rows: MetricRow[] | null = ALL) => ({ joinedOn, rows });
  it('adds up the connected shops with no minimum, against the same weeks last year', async () => {
    const d = await load();
    expect(d.starting).toEqual({ from: '2026-11-21', to: '2026-12-18', lastYearFrom: '2025-11-22', lastYearTo: '2025-12-19', shops: 2, connected: 2, total: { views: 224, calls: 56, directions: 56, websiteClicks: 56 }, compared: { shops: 2, now: { views: 224, calls: 56, directions: 56, websiteClicks: 56 }, lastYear: { views: 224, calls: 56, directions: 56, websiteClicks: 56 } }, joinedAfter: 2, joinedDuring: 0 });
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
    expect(t).toContain("This year, the 1 with last year's figures"); expect(t).toContain('Last year, the same 1');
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
    expect(page({ ...d, starting: null })).not.toMatch(/Where these shops started|latest four weeks/);
  });
});

describe('twelve months, month by month', () => {
  it('is twelve whole months, newest first, the same shops in each', async () => {
    expect([wholeMonths(NOW)[0], wholeMonths(NOW).at(-1), wholeMonths(NOW).length]).toEqual(['2025-12', '2026-11', 12]);
    // On 4 December Google has not finished revising November.
    expect(wholeMonths(new Date('2026-12-04T10:00:00Z')).at(-1)).toBe('2026-10');
    expect(wholeMonths(new Date('2026-12-05T10:00:00Z')).at(-1)).toBe('2026-11');
    const m = await loadMonthByMonth(db(estate()), 't', NOW);
    expect([m.shops, m.connected, m.firstJoined, m.months.length]).toEqual([2, 2, '2026-12-22', 12]);
    expect(m.months[0]).toEqual({ month: '2026-11', label: 'November 2026', views: 240, calls: 60, directions: 60, websiteClicks: 60 });
    expect(m.months.at(-1)).toMatchObject({ month: '2025-12', calls: 62 });
    const t = text(page(await load(), m));
    expect(t).toContain('The latest 12 whole months, across the 2 connected shops, the same shops in every row. The first of them joined on 22 December 2026, so every month here is from before that.');
    expect(t).toContain('because there are more shops, not because of growth');
  });
  it('a shop with one day missing in any month is left out of every row', () => {
    const m = monthByMonth([{ joinedOn: '2026-05-05', rows: ALL }, { joinedOn: '2026-12-22', rows: ALL.filter((r) => r.date !== '2026-03-31') }], NOW);
    expect([m.shops, m.connected, m.firstJoined]).toEqual([1, 2, '2026-05-05']);
    expect(m.months.every((x) => x.calls <= 31)).toBe(true);
    const t = text(renderToStaticMarkup(h(Overview, { data: { rollout: [], needsCall: [], shops: [], week: { days: [], last: null, partial: false }, starting: null } as any, months: m })));
    expect(t).toContain('across 1 of the 2 connected shops'); expect(t).toContain('1 is left out, because we do not hold every day of these months.'); expect(t).toContain('Months from before a shop joined are included.');
    expect(monthByMonth([], NOW)).toEqual({ shops: 0, connected: 0, firstJoined: null, months: [] });
  });
  it('skips test shops, shops off the list and shops with no listing, and a failed read is an error, not a short total', async () => {
    const t = estate(); Object.assign(t.retailers[7], { user_id: 'uz' }); t.users.push(user('uz', 'pz', 1));
    expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(2);
    t.retailers[1].list_status = 'off'; expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(1);
    t.users[0].profiles[0].google_location_name = null as any; expect((await loadMonthByMonth(db(t), 't', NOW)).connected).toBe(0);
    for (const f of ['retailers', 'users', 'daily_metrics']) await expect(loadMonthByMonth(db(estate(), [f]), 't', NOW)).rejects.toThrow();
  });
  it('while loading, and when empty, there is no section; when it fails it says so', async () => {
    const d = await load();
    expect(page(d, null)).not.toContain('Month by month');
    expect(page(d, { shops: 0, connected: 2, firstJoined: null, months: [] })).not.toContain('Month by month');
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
