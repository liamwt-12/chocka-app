/**
 * "Ask me first" means every post (22 Dec 2026), and Chocka keeps its own rule.
 * The real scheduled jobs are run against stand-ins, for both brands.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { postNeedsApproval, asksBeforeEveryPost, handsOffOffered, HANDS_OFF_WORDING_VERSION } from './automation-mode';
import { APPROVAL_REQUIRED_POSTS } from './safe-automation';
import { consoleGate } from './console-api';
import { STELLAR_PRIVACY, STELLAR_TERMS } from './stellar-legal';

const ON = { HANDS_OFF_MODE: 'on' };
const agreed = { automation_mode: 'hands_off', automation_consent_at: '2026-12-10T09:00:00Z', automation_consent_version: HANDS_OFF_WORDING_VERSION };
const stellar = { tenants: { slug: 'stellar' } }, chocka = { tenants: { slug: 'chocka' } };
const needs = (row: any, env: any = {}) => [0, 2, 3, 50].map((n) => postNeedsApproval(row, n, APPROVAL_REQUIRED_POSTS, env));

describe('who is asked about a post', () => {
  it('a Stellar shop is asked every time, whether it chose "ask me first" or has not chosen', () => {
    expect(needs(stellar)).toEqual([true, true, true, true]);
    expect(needs({ ...stellar, automation_mode: 'ask_first' }, ON)).toEqual([true, true, true, true]);
  });
  it('a Stellar shop in hands-off is not asked, and is asked again if hands-off is switched off', () => {
    expect(needs({ ...stellar, ...agreed }, ON)).toEqual([false, false, false, false]);
    expect(needs({ ...stellar, ...agreed }, {})).toEqual([true, true, true, true]);
  });
  it('Chocka is unchanged: the first three only', () => {
    expect(needs(chocka)).toEqual([true, true, false, false]);
    expect(needs(chocka, ON)).toEqual([true, true, false, false]);
    expect(asksBeforeEveryPost(chocka)).toBe(false);
  });
  it('the hands-off choice is Stellar\'s, and off by default', () => {
    expect(handsOffOffered('stellar', {})).toBe(false);
    expect(handsOffOffered('stellar', ON)).toBe(true);
    expect(handsOffOffered('chocka', ON)).toBe(false);
    expect(handsOffOffered(undefined, ON)).toBe(false);
  });
});

// ── The jobs ──
const db: { posts: any[] } = { posts: [] };
const google: string[] = [], emails: any[] = [];
vi.mock('@/lib/email', () => ({ sendEmail: async (m: any) => { emails.push(m); return true; } }));
vi.mock('@/lib/cron', () => ({ verifyCronSecret: () => true, unauthorizedResponse: () => new Response('no', { status: 401 }), generatePostActionHash: () => 'h' }));
vi.mock('@/lib/google', () => ({ refreshAccessToken: async () => 'token', isDeadGrant: () => false }));
vi.mock('@/lib/secrets', () => ({ decryptSecret: () => 'secret', userTokenAad: () => 'aad' }));
vi.mock('@/lib/managed-access', () => ({ MANAGER_EMBED: 'manager', resolveAccess: () => ({ ok: true, encryptedToken: 'x', aadUserId: 'u', via: 'self' }) }));
vi.mock('@/lib/change-log', () => ({ loggedCreatePost: async (_c: any, _t: any, _l: any, content: string) => { google.push(content); return { name: 'g1' }; } }));
vi.mock('@/lib/shop-photos', () => ({ photoUrlForPost: async () => null }));
vi.mock('@/lib/twilio', () => ({ canText: () => false, sendSMS: async () => null, logSMS: async () => null }));
vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: {
    storage: {},
    from: (t: string) => {
      const tests: Array<(r: any) => boolean> = [];
      let patch: any = null;
      const run = () => {
        const hit = (t === 'scheduled_posts' ? db.posts : []).filter((r) => tests.every((f) => f(r)));
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ ...r })), count: hit.length, error: null };
      };
      const q: any = {
        select: () => q, order: () => q, limit: () => q, update: (p: any) => { patch = p; return q; },
        eq: (c: string, v: any) => { tests.push((r) => r[c] === v); return q; },
        is: (c: string, v: any) => { tests.push((r) => (r[c] ?? null) === v); return q; },
        gt: (c: string, v: any) => { tests.push((r) => r[c] > v); return q; },
        lte: (c: string, v: any) => { tests.push((r) => r[c] <= v); return q; },
        then: (res: any) => res(run()),
      };
      return q;
    },
  },
}));
import { GET as publish } from '@/app/api/cron/post-publisher/route';
import { GET as previews } from '@/app/api/cron/post-previews/route';

const call = (f: any) => f(new NextRequest('http://localhost/api/cron/x')).then((r: Response) => r.json());
const HOUR = 3_600_000;
const row = (id: string, brand: any, status: string, due: number, o: any = {}, user: any = {}) => ({
  id, content: id, status, scheduled_for: new Date(Date.now() + due).toISOString(), approved_at: null, campaign_brief_id: null, profile_id: `p-${id}`,
  profiles: { id: `p-${id}`, business_name: `Shop ${id}`, google_location_name: 'l', users: { id: `u-${id}`, email: `${id}@shop.example`, retailers: [{ connection_status: 'connected' }], ...brand, ...user } }, ...o,
});
const status = (id: string) => db.posts.find((p) => p.id === id).status;

describe('the jobs keep to it', () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { db.posts = []; google.length = 0; emails.length = 0; log = vi.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => { log.mockRestore(); delete process.env.HANDS_OFF_MODE; delete process.env.EARLY_POST_PREVIEW_EMAILS; });

  it('publisher: a Stellar post nobody approved goes back to waiting; an approved one goes up; Chocka is untouched', async () => {
    db.posts = [
      row('stellar-unapproved', stellar, 'pending_approval', -HOUR), row('stellar-approved', stellar, 'pending_approval', -HOUR, { approved_at: '2026-12-20T09:00:00Z' }),
      row('chocka-booked', chocka, 'pending_approval', -HOUR),
    ];
    await call(publish);
    expect(google.sort()).toEqual(['chocka-booked', 'stellar-approved']);
    expect(status('stellar-unapproved')).toBe('awaiting_approval');
  });
  it('publisher: a hands-off post goes up while hands-off is on, and waits once it is off', async () => {
    process.env.HANDS_OFF_MODE = 'on';
    db.posts = [row('one', stellar, 'pending_approval', -HOUR, {}, agreed)];
    await call(publish);
    expect(google).toEqual(['one']);
    delete process.env.HANDS_OFF_MODE;
    db.posts = [row('two', stellar, 'pending_approval', -HOUR, {}, agreed)];
    await call(publish);
    expect(google).toEqual(['one']);
    expect(status('two')).toBe('awaiting_approval');
  });
  it('the "approve your post" email goes to Stellar shops only, once', async () => {
    process.env.EARLY_POST_PREVIEW_EMAILS = 'on';
    db.posts = [row('s', stellar, 'awaiting_approval', 5 * HOUR), row('c', chocka, 'awaiting_approval', 5 * HOUR)];
    expect(await call(previews)).toMatchObject({ enabled: true, sent: 1 });
    await call(previews);
    expect(emails.map((e) => e.to)).toEqual(['s@shop.example']);
    // True for a hands-off shop too, which can be sent this about a post that was left waiting.
    expect(emails[0].text).toContain('If you do nothing, this post does not go up.');
    expect(emails[0].text).not.toMatch(/first three|every post/);
  });
});

describe('the rest of the shop flow', () => {
  const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  it('the console answers only on Stellar\'s address, even when it is on', () => {
    process.env.TARKETT_CONSOLE_ENABLED = 'on';
    const at = (slug: string | null) => consoleGate({ headers: { get: () => slug }, cookies: { get: () => undefined } }, false).ok;
    expect([at('stellar'), at('chocka'), at(null)]).toEqual([true, false, false]);
    delete process.env.TARKETT_CONSOLE_ENABLED;
  });
  it('the terms box is at the top of Home, and the choice comes before the suggestions on the connected page', () => {
    const home = src('../components/stellar/Home.tsx');
    expect(home.indexOf('<TermsGate heading="Please read and accept our terms" />')).toBeGreaterThan(0);
    expect(home.indexOf('<TermsGate')).toBeLessThan(home.indexOf('Your listing on Google'));
    const page = src('../components/stellar/Connected.tsx');
    expect(page.indexOf('<AutomationChoice')).toBeLessThan(page.indexOf('See what we could improve'));
  });
  it('the terms and the privacy notice say what the app now does', () => {
    expect(JSON.stringify(STELLAR_TERMS)).toContain('Every post then waits for your yes');
    expect(JSON.stringify(STELLAR_TERMS)).not.toMatch(/first three/);
    // The staff view, and the record of each opening, are promised here: they stand or fall together.
    expect(JSON.stringify(STELLAR_PRIVACY)).toMatch(/dashboard.*each time it is opened/);
    expect(src('./shop-view.ts')).toContain("from('shop_views').insert(");
    expect(src('../stellar-site/index.html')).toContain('Each one waits for the shop\'s yes');
  });
  it('no message still ties new links to one shop', () => {
    for (const f of ['./estate-list.ts', './readiness.ts', '../app/admin/pilot/page.tsx']) expect(src(f)).not.toMatch(/after [A-Z][\w ]+ has connected/);
  });
});
