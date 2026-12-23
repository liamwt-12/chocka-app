import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

/**
 * A shop's first score, made when it connects (lib/first-score.ts), through the
 * real routes. The database here applies its filters, so "only where there is
 * no score yet" is really tested, and every write to it is noted.
 */
const db = vi.hoisted(() => ({ tables: {} as Record<string, any[]>, writes: [] as Array<{ table: string; op: string; row: any }>, failWrite: '' }));
vi.mock('./supabase', () => ({
  supabaseAdmin: {
    from(table: string) {
      const tests: Array<(r: any) => boolean> = [];
      let op = 'select', payload: any, one = false, cols = '';
      const run = () => {
        const rows = (db.tables[table] ||= []);
        if (op === 'insert') {
          if (db.failWrite === table) return { data: null, error: { message: 'down' } };
          rows.push(payload); db.writes.push({ table, op, row: payload }); return { data: null, error: null };
        }
        const hit = rows.filter((r) => tests.every((t) => t(r)));
        if (op === 'update') {
          if (db.failWrite === table) return { data: null, error: { message: 'down' } };
          for (const r of hit) { Object.assign(r, payload); db.writes.push({ table, op, row: payload }); }
        }
        // The brand is only there if it was asked for, as in the real database.
        const data = hit.map(({ tenants, ...r }) => (cols.includes('tenants (') ? { ...r, tenants } : r));
        return { data: one ? data[0] ?? null : data, error: null };
      };
      const q: any = {
        select: (c = '') => { cols = c; return q; }, order: () => q, limit: () => q,
        eq: (c: string, v: any) => { tests.push((r) => r[c] === v); return q; },
        is: (c: string, v: any) => { tests.push((r) => (r[c] ?? null) === v); return q; },
        update: (p: any) => { op = 'update'; payload = p; return q; },
        insert: (p: any) => { op = 'insert'; payload = p; return q; },
        single: () => { one = true; return q; }, maybeSingle: () => { one = true; return q; },
        then: (ok: any, no: any) => Promise.resolve().then(run).then(ok, no),
      };
      return q;
    },
  },
}));

// Just enough of React to open the "you're connected" page without a browser.
const page = vi.hoisted(() => ({ slug: 'stellar', effects: [] as Array<() => void> }));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (first: any) => [first, () => {}],
  useEffect: (f: () => void) => { page.effects.push(f); },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('@/lib/tenant-context', () => ({ useTenant: () => ({ slug: page.slug, wordmark: 'W', supportEmail: 's@example.test' }) }));

import { GET as connectedGET, POST as connectedPOST } from '../app/api/connected/route';
import { POST as auditPOST } from '../app/api/audit/route';
import { POST as pilotPOST } from '../app/api/admin/pilot/route';
import ConnectedPage from '../app/connected/page';
import { firstScore, FIRST_SCORE_WAIT_MS } from './first-score';
import { supabaseAdmin } from './supabase';
import { setGoogleRetryDelaysForTests } from './google';
import { encryptSecret, userTokenAad } from './secrets';
import { createSessionValue, SESSION_COOKIE } from './session';

const U = '11111111-1111-4111-8111-111111111111';
const LOC = 'locations/9';
const reply = (status: number, body: any) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) }) as any;
const LISTING = {
  name: LOC, title: 'Testwell', profile: { description: 'x'.repeat(260) }, regularHours: { periods: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'].map((d) => ({ openDay: d, closeDay: d, openTime: { hours: 9 }, closeTime: { hours: 17 } })) },
  serviceItems: [{}, {}, {}], categories: { primaryCategory: { displayName: 'Flooring shop' } }, websiteUri: 'https://shop.example.test', phoneNumbers: { primaryPhone: '0113 000 0000' },
};
/** Which part of the listing a Google address reads. */
const partOf = (u: string) => (u.includes('/token') ? 'token' : u.includes('getGoogleUpdated') ? 'updates' : u.includes('/attributes') ? 'attributes' : /\/media\b/.test(u) ? 'media' : /\/reviews\b/.test(u) ? 'reviews' : /\/localPosts\b/.test(u) ? 'posts' : u.includes(`${LOC}?readMask`) ? 'listing' : 'other');
let calls: Array<{ method: string; part: string }>;
function google(over: Record<string, () => any> = {}) {
  calls = [];
  global.fetch = vi.fn(async (url: any, init: any) => {
    const part = partOf(String(url));
    calls.push({ method: init?.method ?? 'GET', part });
    if (over[part]) return over[part]();
    return reply(200, ({ token: { access_token: 'at' }, listing: LISTING, attributes: { attributes: [] }, media: { mediaItems: [{}, {}, {}] }, posts: { localPosts: [] }, updates: {},
      reviews: { reviews: [{ starRating: 'FIVE', createTime: '2026-12-01T00:00:00Z', reviewReply: { comment: 'Thanks' } }, { starRating: 'FOUR', createTime: '2026-12-02T00:00:00Z' }], averageRating: 4.5, totalReviewCount: 2 } } as any)[part] ?? {});
  }) as any;
}
const signedIn = { headers: { cookie: '' } as Record<string, string> };
const connect = () => connectedPOST(new NextRequest('https://app.example.test/api/connected', { method: 'POST', ...signedIn }));
const profile = () => db.tables.profiles[0];
const admin = async (body: any, password = 'pw') => { const r = await pilotPOST(new NextRequest('https://app.example.test/api/admin/pilot', { method: 'POST', headers: { authorization: `Bearer ${password}` }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };

let delays: number[];
let lines: string[];
beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(48)); vi.stubEnv('SECRET_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'));
  vi.stubEnv('GOOGLE_CLIENT_ID', 'id'); vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret'); vi.stubEnv('ADMIN_PASSWORD', 'pw');
  delays = setGoogleRetryDelaysForTests([0, 0, 0]);
  signedIn.headers.cookie = `${SESSION_COOKIE}=${createSessionValue(U)}`;
  db.writes = []; db.failWrite = '';
  db.tables = {
    tenants: [{ id: 't-stellar', slug: 'stellar' }],
    users: [{ id: U, tenants: { slug: 'stellar' }, google_refresh_token: encryptSecret('rt', userTokenAad(U)), token_status: 'valid' }],
    profiles: [{ id: 'p1', user_id: U, tenant_id: 't-stellar', created_at: new Date(Date.now() - 5_000).toISOString(), google_location_name: LOC, google_account_id: 'accounts/1', audit_score: null, audit_score_after: null, metrics_backfilled_at: '2026-12-01T00:00:00Z' }],
    retailers: [{ id: 'r1', user_id: U, tenant_id: 't-stellar', name: 'Testwell' }, { id: 'r2', user_id: null, tenant_id: 't-stellar' }, { id: 'r3', user_id: U, tenant_id: 't-chocka' }],
  };
  lines = [];
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a: any[]) => { lines.push(a.map(String).join(' ')); });
  google();
});
afterEach(() => { setGoogleRetryDelaysForTests(delays); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); delete (global as any).fetch; });

describe('a shop that has just connected', () => {
  it('gets the same score the button would give, and one row of history', async () => {
    const res = await connect();
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const score = profile().audit_score;
    expect(score).toBeGreaterThan(0);
    expect(db.writes.map((w) => [w.table, w.op])).toEqual([['profiles', 'update'], ['score_snapshots', 'insert']]);
    expect(db.writes[0].row).toEqual({ audit_score: score, audit_score_after: score });
    expect(db.writes[1].row).toMatchObject({ profile_id: 'p1', tenant_id: 't-stellar', total: score, source: 'connect' });
    // The button, on the same listing with no score.
    Object.assign(profile(), { audit_score: null, audit_score_after: null });
    const button = await (await auditPOST(new NextRequest('https://app.example.test/api/audit', { method: 'POST', ...signedIn }))).json();
    expect(button.audit.score).toBe(score);
  });

  it('is only read on Google: nothing posted, replied to or edited', async () => {
    await connect();
    expect(calls.map((c) => c.part).sort()).toEqual(['attributes', 'listing', 'media', 'posts', 'reviews', 'token', 'updates']);
    expect(calls.filter((c) => c.method !== 'GET').map((c) => c.part)).toEqual(['token']);
  });

  it.each(['token', 'listing', 'attributes', 'media', 'reviews', 'posts'])('if Google cannot give the %s, nothing is written and the shop is told nothing', async (part) => {
    for (const bad of [() => reply(500, { error: 'x' }), () => reply(403, { error: 'x' }), () => { throw new Error('socket'); }]) {
      google({ [part]: bad });
      const res = await connect();
      expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    }
    expect(db.writes).toEqual([]);
    expect(lines.filter((l) => l.includes('not scored, the shop is connected all the same'))).toHaveLength(3);
  });

  it('if Google is too slow it gives up, and a late answer is not written', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let answer: (v: any) => void = () => {};
    google({ reviews: () => new Promise((ok) => { answer = ok; }) });
    const res = connect();
    await vi.advanceTimersByTimeAsync(FIRST_SCORE_WAIT_MS - 1);
    let done = false; res.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await res).status).toBe(200);
    answer(reply(200, { reviews: [] }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(db.writes).toEqual([]);
  });

  it('a score that cannot be saved is logged, not shown, and leaves no history row', async () => {
    db.failWrite = 'profiles';
    expect(await (await connect()).json()).toEqual({ ok: true });
    expect(db.writes).toEqual([]);
    expect(lines.join()).toContain('could not save the score');
  });
});

describe('who is left alone', () => {
  const untouched = async () => { const before = JSON.stringify(db.tables); expect((await connect()).status).toBe(200); expect(JSON.stringify(db.tables)).toBe(before); expect(calls).toEqual([]); };
  it('a shop that already has a score, of either kind, or a score of nought', async () => {
    for (const has of [{ audit_score: 64, audit_score_after: 64 }, { audit_score: null, audit_score_after: 70 }, { audit_score: 0, audit_score_after: null }]) { Object.assign(profile(), has); await untouched(); }
  });
  it('Chocka, and an account with no brand on it', async () => {
    for (const tenants of [{ slug: 'chocka' }, null]) { db.tables.users[0].tenants = tenants; await untouched(); }
  });
  it('a shop whose listing has not been saved yet', async () => {
    profile().google_location_name = null; await untouched();
    db.tables.profiles = []; await untouched();
  });
  it('a shop that connected more than an hour ago: that waits for a person', async () => {
    profile().created_at = new Date(Date.now() - 61 * 60_000).toISOString(); await untouched();
    profile().created_at = 'not a date'; await untouched();
  });
  it('somebody who is not signed in', async () => {
    signedIn.headers.cookie = '';
    expect((await connect()).status).toBe(401);
    expect(calls).toEqual([]);
  });
  it('a score or a new listing that arrives while Google is being read is not overwritten', async () => {
    google({ posts: () => { profile().audit_score = 51; profile().audit_score_after = 51; return reply(200, { localPosts: [] }); } });
    await connect();
    expect([profile().audit_score, db.writes]).toEqual([51, []]);
    Object.assign(profile(), { audit_score: null, audit_score_after: null });
    google({ posts: () => { profile().google_location_name = 'locations/other'; return reply(200, { localPosts: [] }); } });
    await connect();
    expect([profile().audit_score, db.writes]).toEqual([null, []]);
  });
});

describe('"Look at my listing" pressed while the first score is being made', () => {
  const press = async () => { const r = await auditPOST(new NextRequest('https://app.example.test/api/audit', { method: 'POST', ...signedIn })); return { status: r.status, body: await r.json() }; };
  const history = () => db.tables.score_snapshots ?? [];
  /** Reviews read as normal the first time; the button, reading second, is made to wait and then gets `late`. */
  const buttonFinishesLast = async (late: () => any) => {
    let letGo: () => void = () => {};
    const held = new Promise<void>((ok) => { letGo = ok; });
    let asked: () => void = () => {};
    const waiting = new Promise<void>((ok) => { asked = ok; });
    google({ reviews: async () => { asked(); await held; return late(); } });
    const button = press();
    await waiting;
    const many = Array.from({ length: 30 }, () => ({ starRating: 'FIVE', createTime: new Date().toISOString(), reviewReply: { comment: 'Thanks' } }));
    google({ reviews: () => reply(200, { reviews: many, averageRating: 5, totalReviewCount: 30 }) });
    await connect();
    const first = profile().audit_score;
    expect(first).toBeGreaterThan(0);
    letGo();
    return { first, button: await button };
  };

  it('the first score stays, with one history row, and the shop still sees its listing', async () => {
    const { first, button } = await buttonFinishesLast(() => reply(200, { reviews: [] }));
    expect(button.status).toBe(200);
    expect(button.body.audit.score).not.toBe(first); // it really did measure something else
    expect(button.body.scoreAtActivation).toBe(first);
    expect([profile().audit_score, profile().audit_score_after]).toEqual([first, first]);
    expect(history().map((h) => [h.source, h.total])).toEqual([['connect', first]]);
  });
  it('a lower score, because the button could not read the reviews, does not become the starting point', async () => {
    const { first, button } = await buttonFinishesLast(() => reply(403, {}));
    expect(button.body.audit.score).toBeLessThan(first);
    expect([profile().audit_score, profile().audit_score_after, history().length]).toEqual([first, first, 1]);
  });
  it('the button first: its score stays, and the automatic one adds nothing', async () => {
    const { body } = await press();
    await connect();
    expect([profile().audit_score, history().length]).toEqual([body.audit.score, 1]);
    expect(body.scoreAtActivation).toBe(body.audit.score);
  });
  it('a different listing chosen meanwhile does not get this one\'s score', async () => {
    google({ posts: () => { profile().google_location_name = 'locations/other'; return reply(200, { localPosts: [] }); } });
    expect((await press()).status).toBe(200);
    expect([profile().audit_score, history()]).toEqual([null, []]);
  });
  it('a first score that cannot be saved leaves no history row, and the shop still sees its listing', async () => {
    db.failWrite = 'profiles';
    const { status, body } = await press();
    expect([status, body.scoreAtActivation, history()]).toEqual([200, body.audit.score, []]);
    expect(lines.join()).toContain('Failed to save audit scores');
  });
  it('looking again later is as before: the first score stays, the latest moves, and it is a re-check in the history', async () => {
    Object.assign(profile(), { audit_score: 30, audit_score_after: 30 });
    const { body } = await press();
    expect([profile().audit_score, profile().audit_score_after, body.scoreAtActivation]).toEqual([30, body.audit.score, 30]);
    expect(history().map((h) => h.source)).toEqual(['manual']);
  });
  it('Chocka saves exactly as it did before', async () => {
    db.tables.users[0].tenants = { slug: 'chocka' };
    google({ posts: () => { profile().audit_score = 51; return reply(200, { localPosts: [] }); } });
    const { body } = await press();
    expect([profile().audit_score, profile().audit_score_after, body.scoreAtActivation]).toEqual([body.audit.score, body.audit.score, body.audit.score]);
    expect(history().map((h) => h.source)).toEqual(['connect']);
  });
});

describe('when it is asked for', () => {
  const open = async (slug: string, post: () => Promise<any> = async () => reply(200, {})) => {
    const asked: string[] = [];
    page.slug = slug; page.effects = [];
    global.fetch = vi.fn((url: any, init: any) => {
      asked.push(`${init?.method ?? 'GET'} ${url}${init?.keepalive ? ' keepalive' : ''}`);
      return init?.method === 'POST' ? post() : Promise.resolve(reply(200, { connected: true, shop: {}, choices: { posts: false, replies: false } }));
    }) as any;
    ConnectedPage(); page.effects.forEach((f) => f());
    await new Promise((r) => setTimeout(r, 5));
    return asked;
  };
  it('by the Stellar "you\'re connected" page, once it has loaded the saved shop; never by Chocka\'s', async () => {
    expect(await open('stellar')).toEqual(['GET /api/connected', 'POST /api/connected keepalive']);
    expect(await open('chocka')).toEqual(['GET /api/connected']);
  });
  it('and a failure there is caught by the page itself', async () => {
    const caught = vi.fn();
    await open('stellar', () => ({ catch: (f: any) => { f(new Error('offline')); caught(); } }) as any);
    expect(caught).toHaveBeenCalledOnce();
  });
  it('never by the sign-in, the listing picker, or opening the page\'s data', async () => {
    for (const f of ['../app/api/auth/callback/google/route.ts', '../app/api/listings/select/route.ts']) expect(readFileSync(new URL(f, import.meta.url), 'utf8')).not.toMatch(/first-score|firstScore|presence-score/);
    await connectedGET(new NextRequest('https://app.example.test/api/connected', signedIn));
    expect([calls, db.writes]).toEqual([[], []]);
  });
});

describe('the admin page: a dry run first, for a shop that connected earlier', () => {
  beforeEach(() => { profile().created_at = '2026-12-01T00:00:00Z'; });
  it('shows the score and exactly what would be written, and writes nothing', async () => {
    const before = JSON.stringify(db.tables);
    for (const write of [undefined, false, 'true', 1]) {
      const { body } = await admin({ action: 'first_score', retailerId: 'r1', write });
      expect(body.firstScore).toMatchObject({ status: 'dry_run', wouldWrite: { profile: { audit_score: body.firstScore.score, audit_score_after: body.firstScore.score }, history: { source: 'connect', total: body.firstScore.score } } });
      expect(body.firstScore.audit.items.length).toBeGreaterThan(5);
    }
    expect(JSON.stringify(db.tables)).toBe(before);
    expect(db.writes).toEqual([]);
    expect(calls.filter((c) => c.method !== 'GET').every((c) => c.part === 'token')).toBe(true);
  });
  it('writes only the score that was shown, and then what the dry run said', async () => {
    expect((await admin({ action: 'first_score', retailerId: 'r1', write: true })).status).toBe(400);
    expect(calls).toEqual([]);
    const dry = (await admin({ action: 'first_score', retailerId: 'r1' })).body.firstScore;
    expect((await admin({ action: 'first_score', retailerId: 'r1', write: true, expected: dry.score + 1 })).body.firstScore).toEqual({ status: 'different', score: dry.score });
    expect(db.writes).toEqual([]);
    expect((await admin({ action: 'first_score', retailerId: 'r1', write: true, expected: dry.score })).body.firstScore).toMatchObject({ status: 'saved', score: dry.score, historySaved: true });
    expect(db.writes.map((w) => w.row)).toEqual([dry.wouldWrite.profile, { ...dry.wouldWrite.history, measured_at: expect.any(String) }]);
    expect((await admin({ action: 'first_score', retailerId: 'r1', write: true, expected: dry.score })).body.firstScore).toEqual({ status: 'already_scored' });
    expect(db.writes).toHaveLength(2);
  });
  it('refuses a wrong password, a shop that is not connected, and another brand\'s shop', async () => {
    expect((await admin({ action: 'first_score', retailerId: 'r1' }, 'nope')).status).toBe(401);
    for (const retailerId of ['r2', 'r3', 'nobody', undefined]) expect((await admin({ action: 'first_score', retailerId })).status).toBe(400);
    expect(calls).toEqual([]);
  });
  it('says so when the history row could not be saved', async () => {
    db.failWrite = 'score_snapshots';
    expect(await firstScore(supabaseAdmin as any, U, { write: true })).toMatchObject({ status: 'saved', historySaved: false });
  });
});
