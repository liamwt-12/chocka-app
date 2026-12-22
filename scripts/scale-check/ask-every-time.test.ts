/**
 * "Ask me first", replayed end to end through the real routes on simulated shops:
 * Skip means skip, an ignored post does not stop the next one, and turning off
 * the campaign opt-in stops a campaign post. Chocka is run beside it, unchanged.
 */
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { world_, asChocka, sim, world, callCron, advanceMinutes, mod, DAY } from './harness';

vi.mock('@/lib/supabase', async () => ({ supabaseAdmin: (await import('./harness')).dbProxy }));
vi.mock('@/lib/session', () => ({ getSessionUserId: () => 'user-1', clearSessionCookies: () => {} }));

const SLOW = 120_000, HOUR = 3_600_000;
const posts = () => sim.tables.scheduled_posts;
const one = (id: string) => posts().find((p: any) => p.id === id);
const onGoogle = () => world.personas.s1.listings[0].posts.map((p: any) => p.summary);
const waiting = (id: string, dueIn: number, o: any = {}) => posts().push({ id, profile_id: 'profile-1', content: `Words of ${id}.`, status: 'awaiting_approval', approved_at: null, preview_sent_at: null, campaign_brief_id: null, scheduled_for: new Date(Date.now() + dueIn).toISOString(), created_at: new Date().toISOString(), photo_id: null, ...o });
const press = async (url: string, tenant = 'stellar') => {
  const u = new URL(url);
  const { POST } = await mod(`app/api/posts/${u.pathname.split('/').pop()}/route.ts`);
  return (await POST(new NextRequest(url, { method: 'POST', headers: { 'x-tenant-slug': tenant } }))).text();
};
const linkIn = (email: any, part: string) => email.text.split('\n').find((l: string) => /^https?:/.test(l) && l.includes(part));
const chooseHandsOff = async () => {
  const { HANDS_OFF_WORDING_VERSION } = await mod('lib/automation-mode.ts');
  const { POST } = await mod('app/api/automation-mode/route.ts');
  return (await POST(new NextRequest('http://stellar.localhost/api/automation-mode', { method: 'POST', body: JSON.stringify({ mode: 'hands_off', wordingVersion: HANDS_OFF_WORDING_VERSION }) }))).json();
};
const patchSettings = async (body: any) => (await (await mod('app/api/account/delete/route.ts')).PATCH(new NextRequest('http://stellar.localhost/api/account/delete', { method: 'PATCH', body: JSON.stringify(body) }))).status;
const ENV = { HANDS_OFF_MODE: 'on', EARLY_POST_PREVIEW_EMAILS: 'on', SESSION_ACCEPT_LEGACY_COOKIE: 'false' };

describe('ask me first, end to end', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { for (const k of Object.keys(ENV)) delete process.env[k]; });

  it('emailed, then hands-off chosen, then nothing done: the post does not go up, as the email said', async () => {
    const stop = await world_(1, undefined, ENV);
    try {
      waiting('w', 5 * HOUR);
      await callCron('post-previews');
      expect(world.emails).toHaveLength(1);
      expect(await chooseHandsOff()).toMatchObject({ ok: true, mode: 'hands_off', booked: 0 });
      expect(one('w').status).toBe('awaiting_approval');
      advanceMinutes(6 * 60);
      await callCron('post-publisher');
      expect(onGoogle()).toEqual([]);
    } finally { stop(); }
  }, SLOW);

  it('emailed, then hands-off chosen, then Skip pressed in that email: skipped, and it does not go up', async () => {
    const stop = await world_(1, undefined, ENV);
    try {
      waiting('w', 5 * HOUR);
      await callCron('post-previews');
      const skip = linkIn(world.emails[0], 'action=skip');
      await chooseHandsOff();
      expect(await press(skip)).toContain('Nothing will be posted this week.');
      expect(one('w').status).toBe('cancelled');
      advanceMinutes(6 * 60);
      await callCron('post-publisher');
      expect(onGoogle()).toEqual([]);
    } finally { stop(); }
  }, SLOW);

  it('Skip also stops a post that has been approved or booked since; a published one stays published', async () => {
    const stop = await world_(1, undefined, ENV);
    try {
      waiting('w', 5 * HOUR); waiting('up', -DAY, { status: 'published' });
      const { generatePostActionHash } = await mod('lib/cron.ts');
      const link = (id: string, action: string) => `http://stellar.localhost/api/posts/approve?id=${id}&action=${action}&hash=${generatePostActionHash(id, action)}`;
      await press(link('w', 'approve'));
      expect(one('w').status).toBe('pending_approval');
      expect(await press(link('w', 'skip'))).toContain('Skipped');
      expect(one('w').status).toBe('cancelled');
      expect(await press(link('up', 'skip'))).toContain('Already handled');
      expect(one('up').status).toBe('published');
      // Chocka's address: as before, a booked post is not touched by this link.
      waiting('c', 5 * HOUR, { status: 'pending_approval' });
      expect(await press(link('c', 'skip'), 'chocka')).toContain('Already handled');
      expect(one('c').status).toBe('pending_approval');
    } finally { stop(); }
  }, SLOW);

  it('a waiting post nobody has been emailed about is booked by hands-off, with an email and a link that stops it', async () => {
    const stop = await world_(1, undefined, ENV);
    try {
      waiting('w', 3 * DAY);
      expect(await chooseHandsOff()).toMatchObject({ booked: 1 });
      expect(one('w')).toMatchObject({ status: 'pending_approval', approved_at: null });
      expect(world.emails).toHaveLength(1);
      expect(world.emails[0].text).toContain('unless you stop it');
      expect(world.emails[0].text).toContain('Words of w.');
      await press(linkIn(world.emails[0], '/posts/cancel'));
      expect(one('w').status).toBe('cancelled');
    } finally { stop(); }
  }, SLOW);

  it('with no address of the shop\'s own to email, or while paused, hands-off leaves the post waiting', async () => {
    for (const o of [{ managed_by_user_id: 'operator-1' }, { automation_paused_at: '2026-01-01T00:00:00Z' }]) {
      const stop = await world_(1, ({ users }) => { Object.assign(users[0], o); }, ENV);
      try {
        waiting('w', 3 * DAY);
        expect(await chooseHandsOff()).toMatchObject({ ok: true, booked: 0 });
        expect(one('w').status).toBe('awaiting_approval');
        expect(world.emails).toHaveLength(0);
      } finally { stop(); }
    }
  }, SLOW);

  it('if the email with the stop link cannot be sent, hands-off leaves the post waiting, and it does not go up', async () => {
    const stop = await world_(1, undefined, ENV);
    try {
      waiting('w', 3 * DAY);
      const send = globalThis.fetch;
      let tried = 0;
      globalThis.fetch = (async (input: any, init?: RequestInit) => {
        if (String(input?.url ?? input).includes('api.resend.com')) { tried++; return new Response('{"message":"down"}', { status: 500 }); }
        return send(input, init);
      }) as typeof fetch;
      expect(await chooseHandsOff()).toMatchObject({ ok: true, mode: 'hands_off', booked: 0 });
      expect(tried).toBeGreaterThan(0);
      expect(one('w').status).toBe('awaiting_approval');
      advanceMinutes(3 * 24 * 60 + 60);
      await callCron('post-publisher');
      expect(onGoogle()).toEqual([]);
    } finally { stop(); }
  }, SLOW);

  it('while the listing is held, hands-off leaves the post waiting and sends nothing', async () => {
    for (const connection_status of ['check_listing', 'waiting_google']) {
      const stop = await world_(1, (c) => { Object.assign(c.sim.tables.retailers[0], { connection_status, listing_confirmed_at: null }); }, ENV);
      try {
        waiting('w', 3 * DAY);
        expect(await chooseHandsOff()).toMatchObject({ ok: true, held: true, booked: 0 });
        expect(one('w').status).toBe('awaiting_approval');
        expect(world.emails).toHaveLength(0);
      } finally { stop(); }
    }
  }, SLOW);

  it('an ignored post is dropped once its date has passed, and next week\'s is written; one still to come is left alone', async () => {
    const stop = await world_(2);
    try {
      waiting('ignored', -DAY); waiting('to-come', DAY, { profile_id: 'profile-2' });
      const r = await callCron('post-generator');
      expect(r.result.generated).toBe(1);
      expect([one('ignored').status, one('to-come').status]).toEqual(['cancelled', 'awaiting_approval']);
      expect(posts().filter((p: any) => p.profile_id === 'profile-1' && p.status === 'awaiting_approval')).toHaveLength(1);
      expect((await callCron('post-generator')).result.generated).toBe(0);
    } finally { stop(); }
  }, SLOW);

  it('an ignored campaign post stays as it is for Tarkett\'s count, and does not stop the weekly post', async () => {
    const stop = await world_(1);
    try {
      waiting('campaign', -DAY, { campaign_brief_id: 'b1' });
      expect((await callCron('post-generator')).result.generated).toBe(1);
      expect(one('campaign').status).toBe('awaiting_approval');
    } finally { stop(); }
  }, SLOW);

  it('Chocka is unchanged: a waiting post past its date is kept, and no other is written', async () => {
    const stop = await world_(1, asChocka);
    try {
      waiting('chocka', -DAY);
      expect((await callCron('post-generator')).result.generated).toBe(0);
      expect(one('chocka').status).toBe('awaiting_approval');
      expect(posts()).toHaveLength(1);
    } finally { stop(); }
  }, SLOW);

  it('a campaign post booked by the opt-in goes up; once the opt-in is off, it waits, unless the shop approved it', async () => {
    const booked = { status: 'pending_approval', campaign_brief_id: 'b1' };
    const stop = await world_(1, ({ users }) => { users[0].campaign_posts_opt_in = true; });
    try {
      waiting('first', -HOUR, booked);
      await callCron('post-publisher');
      expect(onGoogle()).toEqual(['Words of first.']);
      waiting('second', HOUR, booked); waiting('own', HOUR, { status: 'pending_approval' });
      waiting('approved', HOUR, { ...booked, approved_at: new Date().toISOString() });
      expect(await patchSettings({ campaign_posts_opt_in: false })).toBe(200);
      expect([one('second').status, one('own').status, one('approved').status]).toEqual(['awaiting_approval', 'pending_approval', 'pending_approval']);
      // And the publisher checks for itself, whatever the settings page managed to do.
      waiting('third', -HOUR, booked);
      await callCron('post-publisher');
      expect(one('third').status).toBe('awaiting_approval');
      expect(onGoogle()).toHaveLength(1);
    } finally { stop(); }
  }, SLOW);
});
