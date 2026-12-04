import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { clickToken, verifyClickToken, isGoogleReviewLink } from './review-request-clicks';
import { creditFor, creditLines, networkCredit, OPENED_NOTE } from './review-request-credit';
import { sendRequests, type RequestStore } from './review-requests-data';
import { getTenantBySlug } from './tenant';

const KEY = 'k'.repeat(40);
const ID = '123e4567-e89b-42d3-a456-426614174000';
const REVIEW = 'https://search.google.com/local/writereview?placeid=ChIJexample';
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('the short link in a review request', () => {
  it('is signed: a made-up or altered link is refused before anything is counted', () => {
    const t = clickToken(ID, KEY)!;
    expect(verifyClickToken(t, KEY)).toBe(ID);
    expect(verifyClickToken(t, 'x'.repeat(40))).toBeNull();
    expect(verifyClickToken(t.replace(/.$/, (c) => (c === '0' ? '1' : '0')), KEY)).toBeNull();
    expect(verifyClickToken('not-a-token', KEY)).toBeNull();
  });
  it('only ever goes on to a Google review page', () => {
    expect(isGoogleReviewLink(REVIEW)).toBe(true);
    expect(isGoogleReviewLink('https://example.com/?placeid=x')).toBe(false);
    expect(isGoogleReviewLink(`${REVIEW}&rating=5`)).toBe(false);
  });
  it('reads nothing but the token: no rating, nothing per customer, and it redirects straight on', () => {
    const route = src('app/r/[token]/route.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');  // code only, not comments
    expect(route).not.toMatch(/searchParams|request\.url|nextUrl|rating|stars?/i);
    expect(route).toMatch(/rpc\('review_request_click', \{ p_batch: batchId \}\)/);
    expect(route).toMatch(/if \(error \|\| !isGoogleReviewLink\(link\)\) return notComplete\(\);/);
    expect(src('supabase/migrations/20261204110000_review_request_sends.sql')).not.toMatch(/email|first_name|hash|rating/i);
  });
});

function store(open: boolean): RequestStore & { opened: any[]; closed: any[] } {
  const s: any = { opened: [], closed: [] };
  Object.assign(s, {
    suppressedAmong: async () => new Set(), isSuppressed: async () => false, suppress: async () => true,
    askedBefore: async () => new Map(), sentSince: async () => 0, claim: async () => true, release: async () => {}, record: async () => {},
    openSend: async (row: any) => { s.opened.push(row); return open; }, closeSend: async (id: string, n: number) => { s.closed.push([id, n]); },
  });
  return s;
}
const shop = { id: 'r1', tenantId: 't1', name: 'Example Floors', town: 'Kettleford', contactEmail: 'owner@shop.example.com', reviewLink: REVIEW, logoUpdatedAt: null };
const plan: any = { toSend: [{ row: 2, email: 'a@invalid.example', firstName: 'A', hash: 'a'.repeat(64) }, { row: 3, email: 'b@invalid.example', firstName: 'B', hash: 'b'.repeat(64) }] };

describe('one link per send, shared by every email in it', () => {
  it('every email in the send carries the same short link, for all five stars and the button; the send records how many were asked', async () => {
    vi.stubEnv('SESSION_SECRET', KEY); vi.stubEnv('CANCEL_HASH_SECRET', KEY);
    const sent: any[] = []; const st = store(true);
    const r = await sendRequests(st, shop as any, plan, getTenantBySlug('stellar'), { send: async (e: any) => { sent.push(e); return true; }, env: { REVIEW_REQUESTS: 'on', REVIEW_REQUEST_HASH_KEY: KEY } as any, gapMs: 0 });
    expect(r.sent).toBe(2);
    const links = sent.map((e) => Array.from(String(e.html).matchAll(/href="([^"]+\/r\/[^"]+)"/g)).map((m) => m[1]));
    expect(links[0]).toHaveLength(6);
    expect(new Set([...links[0], ...links[1]]).size).toBe(1);   // the same link everywhere in the send
    expect(sent[0].text).toContain(links[0][0]);
    expect(st.opened).toEqual([expect.objectContaining({ retailer_id: 'r1', review_link: REVIEW, batch_id: r.batchId })]);
    expect(st.closed).toEqual([[r.batchId, 2]]);
    vi.unstubAllEnvs();
  });
  it('if the send cannot be recorded, the emails link to Google directly: nothing is blocked', async () => {
    vi.stubEnv('SESSION_SECRET', KEY); vi.stubEnv('CANCEL_HASH_SECRET', KEY);
    const sent: any[] = [];
    await sendRequests(store(false), shop as any, plan, getTenantBySlug('stellar'), { send: async (e: any) => { sent.push(e); return true; }, env: { REVIEW_REQUESTS: 'on', REVIEW_REQUEST_HASH_KEY: KEY } as any, gapMs: 0 });
    expect(sent[0].html).not.toContain('/r/');
    expect(sent[0].html.match(new RegExp(`href="${REVIEW.replace(/[?]/g, '\\?')}"`, 'g'))).toHaveLength(6);
    vi.unstubAllEnvs();
  });
});

describe('what a shop and Tarkett are told', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const reviews = ['2026-09-20', '2026-10-15', '2026-11-10', '2026-12-02', '2026-12-05', '2026-12-09', '2026-12-20'].map((d) => `${d}T10:00:00Z`);
  it('asked, opened, and new reviews in the 14 days after against the usual, only once the 14 days are over', () => {
    const c = creditFor({ sent_at: '2026-12-01T09:00:00Z', asked: 25, clicks: 9 }, reviews, now);
    expect(c).toMatchObject({ asked: 25, opened: 9, complete: true, newReviews: 3, usual: 0.5 });
    expect(creditLines(c)).toEqual(['1 December: you asked 25 customers. The review page was opened 9 times.', 'In the 14 days after, 3 new reviews arrived on Google. You usually get about 1 in 14 days.']);
    const early = creditFor({ sent_at: '2026-12-25T09:00:00Z', asked: 1, clicks: 1 }, reviews, now);
    expect(early.complete).toBe(false);
    expect(creditLines(early)[1]).toMatch(/^New reviews are counted for 14 days, until 8 January\. So far: 0 new reviews\.$/);
  });
  it('never claims a review came from an ask', () => {
    const all = [...creditLines(creditFor({ sent_at: '2026-12-01T09:00:00Z', asked: 2, clicks: 0 }, reviews, now)), OPENED_NOTE].join(' ');
    expect(all).not.toMatch(/generated|because of|thanks to|brought in|got you|resulted in/i);
    expect(OPENED_NOTE).toMatch(/never say a review came from your ask/);
  });
  it('Tarkett gets network totals only, from finished sends, and only from three shops up', () => {
    const c = (asked: number, complete = true) => ({ sentAt: '2026-11-01T00:00:00Z', asked, opened: 1, complete, newReviews: 1, usual: 0.5 });
    expect(networkCredit([{ retailerId: 'a', credits: [c(5)] }, { retailerId: 'b', credits: [c(5)] }])).toBeNull();
    expect(networkCredit([{ retailerId: 'a', credits: [c(5)] }, { retailerId: 'b', credits: [c(5)] }, { retailerId: 'c', credits: [c(5, false)] }])).toBeNull();
    expect(networkCredit([{ retailerId: 'a', credits: [c(5)] }, { retailerId: 'b', credits: [c(5)] }, { retailerId: 'c', credits: [c(5)] }])).toEqual({ shops: 3, sends: 3, asked: 15, opened: 3, newReviews: 3, usual: 1.5 });
    expect(src('app/console/console-client.tsx')).toMatch(/data\.reviewRequests && \(/);
  });
});
