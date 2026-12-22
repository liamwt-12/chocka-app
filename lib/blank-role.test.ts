import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Google can return a shop's own personal account with no role word. The role
 * filter dropped it unseen, so the shop was told it had no listing. Stellar now
 * looks inside; Chocka must behave exactly as before.
 */

const db = vi.hoisted(() => ({ user: null as any, inserted: [] as { table: string; row: any }[] }));
vi.mock('./welcome', () => ({ sendWelcomeOnce: async () => {} }));
vi.mock('./supabase', () => ({
  supabaseAdmin: {
    from(table: string) {
      let row: any = null, columns = '*';
      const q: any = {
        select: (cols = '*') => { columns = String(cols); return q; }, update: () => q, is: () => q, neq: () => q, limit: () => q, order: () => q,
        eq: (col: string, v: any) => {
          // Like the real one: the brand comes back only if the query asks for it.
          if (table === 'users' && db.user && (col === 'email' || col === 'id')) { row = { ...db.user }; if (!/tenants\s*\(\s*slug\s*\)/.test(columns)) delete row.tenants; }
          if (table === 'tenants' && col === 'slug') row = { id: `tenant-${v}`, slug: v };
          return q;
        },
        insert: (r: any) => { db.inserted.push({ table, row: r }); row = r; return q; },
        single: async () => ({ data: row, error: null }),
        maybeSingle: async () => ({ data: row, error: null }),
        then: (ok: any, no: any) => Promise.resolve({ data: row, error: null }).then(ok, no),
      };
      return q;
    },
  },
}));

import { NextRequest } from 'next/server';
import { getManageableListings, setGoogleRetryDelaysForTests } from './google';
import { encryptSecret, userTokenAad } from './secrets';
import { createSessionValue, SESSION_COOKIE } from './session';
import { getActiveUsersWithProfiles } from './cron';
import { GET as picker } from '../app/api/listings/route';
import { POST as choose } from '../app/api/listings/select/route';
import { GET as signIn } from '../app/api/auth/callback/google/route';

const loc = (id: string, title = 'A Shop') => ({ name: `locations/${id}`, title, metadata: { placeId: `pid-${id}` } });
const reply = (status: number, body: any) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) }) as any;
const BLANK = { name: 'accounts/me', accountName: 'Jo Bloggs', type: 'PERSONAL' };

/** `under` is keyed by account ('accounts/-' is everything reachable); a number is an error status. */
function google(accounts: any[], under: Record<string, any[] | number>) {
  const calls: string[] = [];
  global.fetch = vi.fn(async (url: any, init: any) => {
    const u = String(url);
    calls.push(`${init?.method ?? 'GET'} ${u}`);
    if (u.startsWith('https://oauth2.googleapis.com/token')) return reply(200, { access_token: 'at', refresh_token: 'rt', scope: 'https://www.googleapis.com/auth/business.manage' });
    if (u.includes('/userinfo')) return reply(200, { email: 'jo@example.test', name: 'Jo Bloggs' });
    if (u.includes('mybusinessaccountmanagement')) return reply(200, { accounts });
    const list = u.match(/mybusinessbusinessinformation.*\/(accounts\/[^/]+)\/locations\?/);
    if (list) { const r = under[list[1]] ?? []; return typeof r === 'number' ? reply(r, {}) : reply(200, { locations: r }); }
    return reply(404, {});
  }) as any;
  return calls;
}
const lookup = async (allowBlankPersonal?: boolean) => {
  const lines: string[] = [];
  const listings = await getManageableListings('t', (l) => lines.push(l), allowBlankPersonal === undefined ? undefined : { allowBlankPersonal });
  return { listings, lines };
};

let delays: any;
beforeEach(() => { delays = setGoogleRetryDelaysForTests([0, 0, 0]); db.user = null; db.inserted = []; });
afterEach(() => { setGoogleRetryDelaysForTests(delays); vi.restoreAllMocks(); vi.unstubAllEnvs(); delete (global as any).fetch; });

describe('Stellar: a personal account with a blank role', () => {
  it('is kept, its listing is found, and the wider count is not needed', async () => {
    const calls = google([BLANK], { 'accounts/me': [loc('1')] });
    const { listings, lines } = await lookup(true);
    expect(listings.map((l) => [l.accountName, l.locationName])).toEqual([['accounts/me', 'locations/1']]);
    expect(lines).toEqual(['accounts=1; skipped for role=0; listings=1; each: PERSONAL/no-role:1']);
    expect(calls.join()).not.toContain('accounts/-');
  });

  it('only a blank role on a personal account is let through', async () => {
    google([{ name: 'accounts/g', type: 'LOCATION_GROUP' }, { name: 'accounts/p', type: 'PERSONAL', role: 'COMMUNITY_MANAGER' }],
      { 'accounts/g': [loc('1')], 'accounts/p': [loc('2')], 'accounts/-': [loc('3')] });
    const { listings, lines } = await lookup(true);
    expect(listings).toEqual([]);
    expect(lines[0]).toContain('skipped for role=2');
  });
});

describe('Stellar: nothing found, so count what the sign-in can reach, for the log only', () => {
  it('logs the count and accepts none of it', async () => {
    const calls = google([BLANK], { 'accounts/-': [loc('7', 'Secret Shop'), loc('8')] });
    const { listings, lines } = await lookup(true);
    expect(listings).toEqual([]);
    expect(lines).toEqual(['accounts=1; skipped for role=0; listings=0; each: PERSONAL/no-role:0; everything reachable=2 (log only)']);
    expect(lines.join()).not.toMatch(/Jo|Bloggs|Secret|accounts\/|locations\/|@/);
    expect(calls.join()).not.toContain('mybusiness.googleapis.com/v4'); // no per-listing calls
  });

  it('counts whatever the accounts looked like, including none and an ordinary owner', async () => {
    for (const accounts of [[], [{ ...BLANK, role: 'PRIMARY_OWNER' }]]) {
      google(accounts, { 'accounts/-': [loc('7')] });
      const { listings, lines } = await lookup(true);
      expect(listings).toEqual([]);
      expect(lines[0]).toContain('everything reachable=1 (log only)');
    }
  });

  it.each([[403, 'refused 403'], [429, 'refused 429'], [503, 'refused 503']])('a %i is noted and ignored', async (status, words) => {
    google([BLANK], { 'accounts/-': status as number });
    const { listings, lines } = await lookup(true);
    expect(listings).toEqual([]);
    expect(lines[0]).toContain(`everything reachable=${words} (log only)`);
  });

  it('a dropped connection, or an answer that never comes, is ignored too', async () => {
    google([BLANK], {});
    const normal = global.fetch;
    for (const bad of [() => Promise.reject(new Error('socket')), () => new Promise(() => {})]) {
      vi.useFakeTimers();
      try {
        global.fetch = ((u: any, i: any) => (String(u).includes('accounts/-') ? bad() : (normal as any)(u, i))) as any;
        const p = lookup(true);
        await vi.advanceTimersByTimeAsync(3_000);
        const { listings, lines } = await p;
        expect(listings).toEqual([]);
        expect(lines[0]).toContain('everything reachable=no answer (log only)');
      } finally { vi.useRealTimers(); }
    }
  });

  it('is not asked where there is no log to write: the picker, the save step and the daily check', async () => {
    const calls = google([BLANK], { 'accounts/-': [loc('7')] });
    expect(await getManageableListings('t', undefined, { allowBlankPersonal: true })).toEqual([]);
    expect(calls.join()).not.toContain('accounts/-');
  });
});

describe('the sign-in itself, for each brand', () => {
  const arrive = async (slug: string) => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id'); vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.test');
    vi.stubEnv('SESSION_SECRET', 'x'.repeat(48)); vi.stubEnv('SECRET_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'));
    db.user = { id: '11111111-1111-4111-8111-111111111111', email: 'jo@example.test', tenant_id: `tenant-${slug}`, onboarding_step: 'connect', google_refresh_token: null };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await signIn(new NextRequest('https://app.example.test/api/auth/callback/google?code=c', { headers: { 'x-tenant-slug': slug } }));
    return { to: new URL(res.headers.get('location')!).pathname, log: log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('listings lookup')), saved: db.inserted.filter((i) => i.table === 'profiles').map((i) => i.row) };
  };

  it('Stellar connects the shop, under its own account id', async () => {
    google([BLANK], { 'accounts/me': [loc('7')] });
    const r = await arrive('stellar');
    expect(r.to).toBe('/connected');
    expect(r.saved).toHaveLength(1);
    expect(r.saved[0]).toMatchObject({ google_account_id: 'accounts/me', google_location_name: 'locations/7' });
  });

  it.each([['found', [loc('7')]], ['refused', 403], ['busy', 503]])('Stellar, nothing in the account and the wider count is %s: nothing is saved and the shop still gets the "no listing" page', async (_n, wider) => {
    google([BLANK], { 'accounts/-': wider as any });
    const r = await arrive('stellar');
    expect(r.saved).toEqual([]);
    expect(r.to).toBe('/no-profile');
    expect(r.log).toHaveLength(1);
  });

  it('Chocka is unchanged: the same account is still skipped, nothing extra is asked of Google, and the person lands where they always did', async () => {
    const calls = google([BLANK], { 'accounts/me': [loc('1')], 'accounts/-': [loc('7')] });
    const r = await arrive('chocka');
    expect(r).toEqual({ to: '/no-profile', saved: [], log: ['[auth] listings lookup: accounts=1; skipped for role=1; listings=0; each: PERSONAL/no-role:skipped'] });
    expect(calls.map((c) => c.split('?')[0])).toEqual([
      'POST https://oauth2.googleapis.com/token',
      'GET https://www.googleapis.com/oauth2/v2/userinfo',
      'GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts',
    ]);
  });

  it('Chocka is unchanged: an ordinary owner gets the same calls, the same listing and the same log line', async () => {
    const calls = google([{ name: 'accounts/me', type: 'PERSONAL', role: 'PRIMARY_OWNER' }, { name: 'accounts/x', type: 'PERSONAL' }], { 'accounts/me': [loc('1')], 'accounts/x': [loc('2')] });
    const { listings, lines } = await lookup();
    expect(listings).toEqual([{ accountName: 'accounts/me', accountDisplay: '', accountType: 'PERSONAL', accountRole: 'PRIMARY_OWNER', locationName: 'locations/1', title: 'A Shop', address: '', latitude: undefined, longitude: undefined, category: '', placeId: 'pid-1', hasVoiceOfMerchant: undefined }]);
    expect(lines).toEqual(['accounts=2; skipped for role=1; listings=1; each: PERSONAL/PRIMARY_OWNER:1, PERSONAL/no-role:skipped']);
    expect(calls).toHaveLength(2);
  });

  // If one of these stopped loading the shop's brand, the shop would be treated as
  // Chocka and the fix would switch itself off with no error anywhere.
  describe.each(['stellar', 'chocka'])('the picker and the save step load the brand (%s)', (slug) => {
    const ID = '11111111-1111-4111-8111-111111111111';
    const cookie = () => {
      vi.stubEnv('SESSION_SECRET', 'x'.repeat(48)); vi.stubEnv('SECRET_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'));
      db.user = { id: ID, email: 'jo@example.test', tenant_id: `tenant-${slug}`, tenants: { slug }, token_status: 'valid', managed_by_user_id: null, google_refresh_token: encryptSecret('rt', userTokenAad(ID)) };
      return { cookie: `${SESSION_COOKIE}=${createSessionValue(ID)}` };
    };

    it('picker', async () => {
      const calls = google([BLANK], { 'accounts/me': [loc('1')] });
      const res = await picker(new NextRequest('https://app.example.test/api/listings', { headers: cookie() }));
      expect(res.status).toBe(200);
      expect((await res.json()).listings.map((l: any) => l.locationName)).toEqual(slug === 'stellar' ? ['locations/1'] : []);
      expect(calls.join()).not.toContain('accounts/-');
    });

    it('save step', async () => {
      const calls = google([BLANK], { 'accounts/me': [loc('1')] });
      const res = await choose(new NextRequest('https://app.example.test/api/listings/select', { method: 'POST', headers: cookie(), body: JSON.stringify({ accountName: 'accounts/me', locationName: 'locations/1' }) }));
      expect(res.status).toBe(slug === 'stellar' ? 200 : 403);
      expect(calls.join()).not.toContain('accounts/-');
    });
  });

  it('the daily check loads the brand too', async () => {
    let columns = '';
    const q: any = { select: (c: string) => { columns = c; return q; }, or: () => q, then: (ok: any) => ok({ data: [], error: null }) };
    await getActiveUsersWithProfiles({ from: () => q }, 'test', { includeHeld: true });
    expect(columns).toMatch(/tenants\s*\(\s*slug\s*\)/);
  });

  it('every place that looks up listings turns the new rule on for Stellar only', () => {
    const src = (f: string) => readFileSync(new URL(`../app/api/${f}/route.ts`, import.meta.url), 'utf8');
    const cb = src('auth/callback/google');
    expect(cb).toContain("logLookup, { allowBlankPersonal: tenant.slug === 'stellar' })");
    expect(cb).toContain("newUser.tenant_id ?? null, null, tenant.slug === 'stellar')");
    expect(cb).toContain("tenant.slug === 'stellar' && (await userBelongsToTenant(existingUser.tenant_id, 'stellar'))");
    // Not for an operator's sign-in, which can reach many shops' listings.
    for (const f of ['listings', 'listings/select']) expect(src(f)).toContain("{ allowBlankPersonal: access.via === 'self' && getTenantForRow(user as any).slug === 'stellar' }");
    expect(src('cron/metrics-sync')).toContain("{ allowBlankPersonal: getTenantForRow(user).slug === 'stellar' }");
  });
});
