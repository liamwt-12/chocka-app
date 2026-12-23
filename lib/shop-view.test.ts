import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

/**
 * The month-by-month figures on a shop's Home, and the read-only "View as shop" for
 * operators, through the real routes. The database here applies its filters and hands
 * back only the columns asked for, and notes every write.
 */
const db = vi.hoisted(() => ({ tables: {} as Record<string, any[]>, writes: [] as any[], asked: [] as string[], cols: [] as string[], fail: '' }));
vi.mock('./supabase', () => ({
  supabaseAdmin: {
    from(table: string) {
      const tests: Array<(r: any) => boolean> = [];
      let op = 'select', payload: any, one = false, cols = '', range: [number, number] | null = null, max = Infinity, order: Array<[string, boolean]> = [], counted = false;
      const run = () => {
        db.asked.push(`${op} ${table}`);
        if (db.fail === `${op} ${table}`) return { data: null, count: null, error: { message: 'down' } };
        const rows = (db.tables[table] ||= []);
        if (op !== 'select') { db.writes.push({ table, op, row: payload }); if (op === 'insert') rows.push(payload); return { data: null, error: null }; }
        let hit = rows.filter((r) => tests.every((t) => t(r)));
        const count = counted ? hit.length : null;
        for (const [c, up] of [...order].reverse()) hit = [...hit].sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0) * (up ? 1 : -1));
        hit = range ? hit.slice(range[0], range[1] + 1) : hit.slice(0, Math.min(max, 1000));
        const wanted = cols.replace(/\([^)]*\)/g, '').split(',').map((c) => c.trim());
        const data = hit.map((r) => (cols === '*' ? { ...r } : Object.fromEntries(wanted.map((c) => [c, r[c] ?? null]))));
        return { data: one ? data[0] ?? null : data, count, error: null };
      };
      const q: any = {
        select: (c = '', o?: any) => { cols = c; db.cols.push(`${table}: ${c}`); counted = !!o?.count; return q; },
        eq: (c: string, v: any) => { tests.push((r) => r[c] === v); return q; },
        gte: (c: string, v: any) => { tests.push((r) => r[c] >= v); return q; },
        lte: (c: string, v: any) => { tests.push((r) => r[c] <= v); return q; },
        order: (c: string, o?: any) => { order.push([c, o?.ascending !== false]); return q; },
        range: (a: number, b: number) => { range = [a, b]; return q; }, limit: (m: number) => { max = m; return q; },
        single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
        then: (ok: any, no: any) => Promise.resolve().then(run).then(ok, no),
      };
      for (const w of ['insert', 'update', 'upsert', 'delete']) q[w] = (p: any) => { op = w; payload = p; return q; };
      return q;
    },
  },
}));

import * as figures from '../app/api/figures/route';
import * as shopView from '../app/api/admin/shop-view/route';
import { loadShopRows, shopMonths } from './shop-figures';
import { loadMetricRows, addDaysIso, DAILY_METRICS } from './metrics';
import { supabaseAdmin } from './supabase';
import { createSessionValue, SESSION_COOKIE } from './session';
import { StellarFiguresTable } from '../components/stellar/FiguresTable';
import ShopViewPage from '../components/admin/ShopViewPage';
import { STELLAR_PRIVACY } from './stellar-legal';

const NOW = new Date('2026-12-23T10:00:00Z');
const U = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
/** 541 days up to 21 Dec 2026, every metric, one of each a day (two website clicks), as a new shop has. */
const history = (profile_id: string) => Array.from({ length: 541 }, (_, i) => addDaysIso('2026-12-21', -i)).flatMap((date) => DAILY_METRICS.map((metric) => ({ profile_id, date, metric, value: metric === 'WEBSITE_CLICKS' ? 2 : 1 })));
const mine = (id = U) => figures.GET(new NextRequest('https://app.example.test/api/figures', { headers: id ? { cookie: `${SESSION_COOKIE}=${createSessionValue(id)}` } : {} }));
const view = async (body: any = { retailerId: 'r1' }, password = 'pw') => { const r = await shopView.POST(new NextRequest('https://app.example.test/api/admin/shop-view', { method: 'POST', headers: { authorization: `Bearer ${password}` }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const SECRETS = ['Olive Owner', 'olive@shop.example.test', '07700900000', 'Rita Reviewer', 'terrible underlay', 'sorry about the underlay', 'refresh-token', 'support note'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(48)); vi.stubEnv('ADMIN_PASSWORD', 'pw');
  db.writes = []; db.asked = []; db.cols = []; db.fail = '';
  db.tables = {
    tenants: [{ id: 't-stellar', slug: 'stellar' }, { id: 't-chocka', slug: 'chocka' }],
    users: [
      { id: U, tenants: { slug: 'stellar' }, name: 'Olive Owner', email: 'olive@shop.example.test', phone_number: '07700900000', google_refresh_token: 'refresh-token', token_status: 'valid', auto_post_enabled: true, auto_reply_enabled: false, automation_mode: 'ask_first' },
      { id: U2, tenants: { slug: 'chocka' }, token_status: 'valid' },
    ],
    profiles: [{ id: 'p1', user_id: U, business_name: 'Testwell', city: 'Leeds', created_at: '2026-12-01T09:00:00Z', google_location_name: 'locations/9', audit_score: 55, audit_score_after: 62 }, { id: 'p2', user_id: U2, business_name: 'Other', google_location_name: 'locations/2' }],
    retailers: [{ id: 'r1', tenant_id: 't-stellar', user_id: U, name: 'Testwell Ltd', contact_email: 'olive@shop.example.test', support_note: 'support note' }, { id: 'r2', tenant_id: 't-stellar', user_id: null, name: 'Not yet' }, { id: 'r3', tenant_id: 't-chocka', user_id: U2, name: 'Other brand' }],
    daily_metrics: [...history('p1'), ...history('p2').map((r) => ({ ...r, value: 1000 }))],
    score_snapshots: [{ profile_id: 'p1', measured_at: '2026-12-01T09:00:00Z', total: 55, checks: [{ key: 'old', label: 'Old check', score: 0, max: 1, detail: '' }] }, { profile_id: 'p1', measured_at: '2026-12-20T09:00:00Z', total: 62, checks: [{ key: 'photos', label: 'Photos', score: 10, max: 10, detail: '21 photos', status: 'green' }] }],
    scheduled_posts: [{ profile_id: 'p1', content: 'New oak ranges in.', status: 'published', scheduled_for: '2026-12-10T09:00:00Z', published_at: '2026-12-10T09:05:00Z' }, { profile_id: 'p2', content: 'Not this shop', status: 'published', scheduled_for: '2026-12-11T09:00:00Z' }],
    change_log: [
      { id: 'c1', profile_id: 'p1', created_at: '2026-12-12T09:00:00Z', action: 'reply_review', target: 'reviews/Rita Reviewer', source: 'review-alerts', status: 'applied', before_value: { comment: 'terrible underlay' }, after_value: { comment: 'sorry about the underlay' } },
      { id: 'c2', profile_id: 'p1', created_at: '2026-12-11T09:00:00Z', action: 'update_location', target: 'regularHours', source: 'onboarding', status: 'applied', reverted_at: '2026-12-13T09:00:00Z' },
      { id: 'c3', profile_id: 'p1', created_at: '2026-12-10T09:00:00Z', action: 'create_post', target: 'x', source: 'post-publisher', status: 'failed' },
    ],
    reviews: [{ profile_id: 'p1', reviewer_name: 'Rita Reviewer', comment: 'terrible underlay' }],
  };
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
  global.fetch = vi.fn(() => { throw new Error('nothing here may call out'); }) as any;
});
afterEach(() => { expect(global.fetch).not.toHaveBeenCalled(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); delete (global as any).fetch; });

describe('the months a shop sees', () => {
  it('are whole months only, newest first, added up from that shop\'s own days', async () => {
    const res = await mine();
    const { months } = await res.json();
    expect(res.status).toBe(200);
    expect(months).toHaveLength(17); // Google's 540 days hold 17 whole months: not December 2026, not the end of June 2025
    expect(months[0]).toEqual({ month: '2026-11', label: 'November 2026', views: 120, calls: 30, directions: 30, websiteClicks: 60 });
    expect(months[16]).toMatchObject({ month: '2025-07', calls: 31, websiteClicks: 62 });
    expect(db.writes).toEqual([]);
  });
  it('reach 18 once the history is that long, and never more', async () => {
    db.tables.daily_metrics = Array.from({ length: 800 }, (_, i) => ({ profile_id: 'p1', date: addDaysIso('2026-12-21', -i), metric: 'CALL_CLICKS', value: 1 }));
    const { months } = await (await mine()).json();
    expect([months.length, months[17].month]).toEqual([18, '2025-06']);
  });
  it('last month waits until Google has finished with it', () => {
    const rows = history('p1').map((r) => ({ ...r }));
    const more = Array.from({ length: 10 }, (_, i) => ({ date: addDaysIso('2026-12-22', i), metric: 'CALL_CLICKS', value: 1 }));
    expect(shopMonths([...rows, ...more], new Date('2027-01-04T10:00:00Z'))[0].month).toBe('2026-11');
    expect(shopMonths([...rows, ...more], new Date('2027-01-06T10:00:00Z'))[0].month).toBe('2026-12');
  });
  it('a month we hold too little of is left out, not shown as nought', () => {
    const rows = history('p1').filter((r) => !(r.date >= '2026-03-01' && r.date <= '2026-03-20'));
    expect(shopMonths(rows, NOW).map((m) => m.month)).not.toContain('2026-03');
    expect(shopMonths([], NOW)).toEqual([]);
  });
  it('the reads side by side give every day once, the same as one long read', async () => {
    const key = (r: any) => `${r.date} ${r.metric} ${r.value}`;
    const split = (await loadShopRows(supabaseAdmin as any, 'p1', NOW)).map(key).sort();
    expect(split).toEqual((await loadMetricRows(supabaseAdmin as any, 'p1', '2025-06-01', '2026-12-23')).map(key).sort());
    expect(new Set(split).size).toBe(541 * DAILY_METRICS.length);
  });
  it('only for a signed-in Stellar shop: Chocka is refused before any figures are read', async () => {
    expect((await mine('')).status).toBe(401);
    expect((await mine(U2)).status).toBe(404);
    expect(db.asked).not.toContain('select daily_metrics');
  });
  it('a failed read is an error, never an empty or part table', async () => {
    db.fail = 'select daily_metrics';
    const res = await mine();
    expect([res.status, await res.json()]).toEqual([500, { error: 'Could not load' }]);
  });
  it('the table and Home name website clicks', () => {
    const html = renderToStaticMarkup(h(StellarFiguresTable, { months: [{ month: '2026-11', label: 'November 2026', views: 12345, calls: 1, directions: 2, websiteClicks: 33 }] }));
    expect(html).toContain('Website clicks'); expect(html).toContain('12,345'); expect(html).toContain('<td>33</td>');
    expect(readFileSync(new URL('../components/stellar/Home.tsx', import.meta.url), 'utf8')).toContain("['Website clicks', figures.websiteClicks]");
  });
});

describe('View as shop', () => {
  it('writes one line first (which shop, and when) and nothing else', async () => {
    const { status, body } = await view();
    expect(status).toBe(200);
    expect(db.writes).toEqual([{ table: 'shop_views', op: 'insert', row: { retailer_id: 'r1', tenant_id: 't-stellar', viewed_at: NOW.toISOString() } }]);
    const at = db.asked.indexOf('insert shop_views');
    for (const t of ['users', 'profiles', 'scheduled_posts', 'change_log', 'score_snapshots', 'daily_metrics']) expect(db.asked.indexOf(`select ${t}`)).toBeGreaterThan(at);
    expect(body.view.opened).toEqual({ count: 1, recent: [NOW.toISOString()] });
    expect((await view()).body.view.opened.count).toBe(2);
  });
  it('does not open if the line cannot be written, for instance before the table exists', async () => {
    db.fail = 'insert shop_views';
    const { status, body } = await view();
    expect([status, Object.keys(body)]).toEqual([503, ['error']]);
    expect(db.asked).not.toContain('select profiles');
  });
  it('shows the score, checks, figures, posts, changes and what is on, for that shop only', async () => {
    const { view: v } = (await view()).body;
    expect(v.shop).toEqual({ name: 'Testwell', city: 'Leeds', connected: true, joinedOn: '2026-12-01T09:00:00Z' });
    expect(v.score).toMatchObject({ now: 62, start: 55, measuredAt: '2026-12-20T09:00:00Z', checks: [{ key: 'photos', score: 10, max: 10 }] });
    expect(v.last28).toEqual({ from: '2026-11-21', to: '2026-12-18', views: 112, calls: 28, directions: 28, websiteClicks: 56 });
    expect(v.months).toEqual((await (await mine()).json()).months);
    expect(v.posts).toEqual([{ content: 'New oak ranges in.', when: '2026-12-10T09:05:00Z', state: 'Published' }]);
    expect(v.changes).toEqual([{ when: '2026-12-12T09:00:00Z', what: 'Reply to a review', undone: false }, { when: '2026-12-11T09:00:00Z', what: 'Opening hours', undone: true }]);
    expect(v.working).toMatchObject({ posts: true, replies: false, paused: false });
  });
  it('leaves out names, contact details, and the words of reviews and replies', async () => {
    const { body } = await view();
    const html = renderToStaticMarkup(h(ShopViewPage, { view: body.view, onBack: () => {} }));
    for (const s of SECRETS) { expect(JSON.stringify(body)).not.toContain(s); expect(html).not.toContain(s); }
    expect(db.asked).not.toContain('select reviews');
    // And they are not even read.
    const read = db.cols.join('\n');
    expect(read).not.toMatch(/\*|email|phone|before_value|after_value|refresh_token|contact|note/);
    expect(db.cols.find((c) => c.startsWith('users:'))).not.toMatch(/\bname\b/);
  });
  it('the page says it is read only, and its one button goes back', async () => {
    const html = renderToStaticMarkup(h(ShopViewPage, { view: (await view()).body.view, onBack: () => {} }));
    expect(html).toContain('Read only. You are not signed in as the shop.');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('Back to the list');
    expect(html).not.toMatch(/<a |<form|<input/);
  });
  it('gives no session: no cookie is set', async () => {
    const r = await shopView.POST(new NextRequest('https://app.example.test/api/admin/shop-view', { method: 'POST', headers: { authorization: 'Bearer pw' }, body: '{"retailerId":"r1"}' }));
    expect(r.headers.get('set-cookie')).toBeNull();
  });
  it('refuses a wrong password, a shop that is not connected, another brand\'s shop and an unknown one, and records nothing', async () => {
    expect((await view(undefined, 'nope')).status).toBe(401);
    expect(db.asked).toEqual([]);
    expect((await view({ retailerId: 'r2' })).status).toBe(400);
    for (const retailerId of ['r3', 'nobody']) expect((await view({ retailerId })).status).toBe(404);
    expect((await view({})).status).toBe(400);
    expect(db.writes).toEqual([]);
  });
  it('a part that cannot be read stops the page: it is never shown as none', async () => {
    for (const t of ['users', 'profiles', 'score_snapshots', 'scheduled_posts', 'change_log', 'daily_metrics']) { db.fail = `select ${t}`; const r = await view(); expect([t, r.status, r.body.view]).toEqual([t, 500, undefined]); }
  });
  it('neither route offers any other method', () => {
    const methods = (m: object) => Object.keys(m).filter((k) => /^[A-Z]+$/.test(k));
    expect([methods(figures), methods(shopView)]).toEqual([['GET'], ['POST']]);
  });
  it('the privacy notice tells shops, just before "Your Google account"', () => {
    const at = STELLAR_PRIVACY.sections.findIndex((s) => s.id === 'staff-view');
    expect(STELLAR_PRIVACY.sections[at + 1].id).toBe('google');
    expect(STELLAR_PRIVACY.sections[at].heading).toBe('When we look at your dashboard');
    expect(STELLAR_PRIVACY.sections[at].paragraphs).toEqual(["People who work on Stellar Local can look at a read-only summary of your shop's dashboard, to help you, fix problems and check the service is working. It shows your score, your Google figures, your posts and the changes we have made. They cannot change anything from it, and we keep a record of each time it is opened."]);
    expect(readFileSync(new URL('../stellar-site/privacy/index.html', import.meta.url), 'utf8')).toContain('When we look at your dashboard');
  });
});
