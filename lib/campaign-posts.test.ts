import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parseBrief, shopsForBrief, startingStatus, briefResult, campaignPostsEnabled, campaignPostEmailsEnabled, campaignPostEmail } from './campaign-posts';

const NOW = new Date('2026-11-24T12:00:00Z');
const GOOD = 'New this month in the showroom: the latest Tarkett luxury vinyl range in warm oak and stone finishes. Pop in to see the samples and talk to us about your room.';
const src = (f: string) => readFileSync(resolve(__dirname, f), 'utf8');

describe('Tarkett campaign posts', () => {
  it('is off by default', () => {
    expect(campaignPostsEnabled({})).toBe(false);
    expect(campaignPostsEnabled({ CAMPAIGN_POSTS: 'on' })).toBe(true);
  });
  it('a brief is checked like any post, and goes up a few days ahead by default', () => {
    const ok = parseBrief({ body: GOOD, regions: 'North, South' }, NOW);
    expect(ok).toMatchObject({ ok: true, brief: { regions: ['North', 'South'], postOn: '2026-11-29T10:00:00.000Z' } });
    expect(parseBrief({ body: 'Hi' }, NOW).ok).toBe(false);
    expect(parseBrief({ body: GOOD, postOn: '2026-11-25' }, NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/at least 2 days ahead/) });
    expect(parseBrief({ body: GOOD, postOn: 'soon' }, NOW).ok).toBe(false);
  });
  it('goes to connected shops only, in the regions chosen', () => {
    const shops = [
      { retailerId: 'a', region: 'North', profileId: 'p1', optedIn: false },
      { retailerId: 'b', region: 'South', profileId: 'p2', optedIn: true },
      { retailerId: 'c', region: 'North', profileId: null, optedIn: false },
      { retailerId: 'd', region: null, profileId: 'p4', optedIn: false },
    ];
    expect(shopsForBrief(shops, null).map((s) => s.retailerId)).toEqual(['a', 'b', 'd']);
    expect(shopsForBrief(shops, ['North']).map((s) => s.retailerId)).toEqual(['a']);
  });
  it('always waits for the shop, unless the shop itself opted in; hands-off plays no part', () => {
    expect(startingStatus({ optedIn: false })).toBe('awaiting_approval');
    expect(startingStatus({ optedIn: true })).toBe('pending_approval');
    expect(startingStatus.length).toBe(1);
    expect(src('./campaign-posts.ts').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/automation_mode|hands_off|isHandsOff/);
  });
  it('switching to hands-off never books or drops a campaign post; the publisher never puts an opted-in one back', () => {
    const mode = src('../app/api/automation-mode/route.ts');
    const updates = mode.match(/\.eq\('status', AWAITING_APPROVAL\)[^;]*;/g) || [];
    expect(updates.length).toBe(3); // reading the waiting ones, booking each, dropping the out-of-date ones
    for (const u of updates) expect(u).toMatch(/\.is\('campaign_brief_id', null\)/);
    expect(src('../app/api/cron/post-publisher/route.ts')).toMatch(/!post\.approved_at && !post\.campaign_brief_id/);
  });
  it('counts accepted, declined, waiting and ignored', () => {
    const r = briefResult([
      { status: 'published', scheduled_for: '2026-11-20T10:00:00Z' },
      { status: 'pending_approval', scheduled_for: '2026-11-30T10:00:00Z' },
      { status: 'cancelled', scheduled_for: '2026-11-30T10:00:00Z' },
      { status: 'awaiting_approval', scheduled_for: '2026-11-30T10:00:00Z' },
      { status: 'awaiting_approval', scheduled_for: '2026-11-20T10:00:00Z' },
      { status: 'failed', scheduled_for: '2026-11-20T10:00:00Z', approved_at: '2026-11-19T10:00:00Z' },
    ], NOW);
    expect(r).toEqual({ shops: 6, accepted: 3, declined: 1, waiting: 1, ignored: 1, published: 1 });
  });
});

describe('the note to a shop when a campaign post arrives', () => {
  it('is off by default, and only sent from the brief route while it is on', () => {
    expect(campaignPostEmailsEnabled({})).toBe(false);
    expect(src('../app/api/console/briefs/route.ts')).toMatch(/if \(to && campaignPostEmailsEnabled\(\)\)/);
  });
  it('is plain text, says it waits for the shop, and links to Home; no dash, no "free"', () => {
    const m = campaignPostEmail({ postOn: '2026-11-29T10:00:00Z', optedIn: false, homeUrl: 'https://app.example/dashboard', brandName: 'Stellar Local' });
    expect(m.subject).toBe('A Tarkett campaign post is waiting for you');
    expect(m.text).toMatch(/only if you approve it, and it would go up on Sunday 29 November/);
    expect(m.text).toMatch(/approve, change or skip it, open your Home page:\nhttps:\/\/app\.example\/dashboard/);
    expect(m.text).toMatch(/If you do nothing, it does not go up\./);
    const o = campaignPostEmail({ postOn: '2026-11-29T10:00:00Z', optedIn: true, homeUrl: 'https://app.example/dashboard', brandName: 'Stellar Local' });
    expect(o.text).toMatch(/booked to go up/);
    expect(o.text).not.toMatch(/does not go up/);
    for (const t of [m.text, o.text]) expect(t).not.toMatch(/<|\u2014|\bfree\b/i);
  });
  it('goes to the shop\'s own address only, never an operator account', () => {
    expect(src('../app/api/console/briefs/route.ts')).toMatch(/email: shopContactEmail\(u\)/);
  });
});
