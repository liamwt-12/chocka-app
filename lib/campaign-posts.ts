/**
 * Tarkett campaign posts (CAMPAIGN_POSTS, off by default).
 *
 * A named Tarkett console user writes a brief: the words of a post, an optional
 * image, and which shops (all connected shops, or some regions). Each connected
 * shop gets its own post made from it, WAITING FOR THE SHOP'S APPROVAL. That holds
 * for hands-off shops too: hands-off covers the posts we write for a shop, not a
 * supplier's campaign. Only a shop that has itself opted in to campaign posts
 * (users.campaign_posts_opt_in, off by default, set only by the shop in Settings)
 * has them booked without asking. A shop can decline (the dashboard's Skip). Tarkett
 * sees, per brief, how many shops accepted, declined or ignored it, and nothing else
 * about the shops' posts.
 *
 * Pure here; app/api/console/briefs does the reading and writing.
 */
import { validateContent } from './ai';
import { AWAITING_APPROVAL, PUBLISHABLE } from './safe-automation';
import { shopPhotosEnabled, PHOTO_BUCKET, PUBLISH_URL_SECONDS, type PhotoDb, type PhotoStorage } from './shop-photos';

export function campaignPostsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.CAMPAIGN_POSTS || '').trim().toLowerCase() === 'on';
}

/** How far ahead a campaign post goes up by default, so shops have time to read it. */
export const DEFAULT_LEAD_DAYS = 5;
export const MIN_LEAD_DAYS = 2;

export interface BriefInput { body: string; regions: string[] | null; postOn: string }

export function parseBrief(input: any, now: Date = new Date()): { ok: true; brief: BriefInput } | { ok: false; error: string } {
  const body = String(input?.body ?? '').replace(/\r/g, '').trim();
  const check = validateContent(body, 'post');
  if (!check.valid) return { ok: false, error: check.reason === 'length out of range' ? 'The post needs to be between a couple of sentences and a short paragraph.' : `That wording cannot go up (${check.reason}). Please change it.` };
  const regions = String(input?.regions ?? '').split(',').map((r) => r.trim()).filter(Boolean).slice(0, 20);
  const earliest = new Date(now.getTime() + MIN_LEAD_DAYS * 86_400_000);
  let postOn: Date;
  if (input?.postOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.postOn))) return { ok: false, error: 'The date must be a date.' };
    postOn = new Date(`${input.postOn}T10:00:00Z`);
    if (isNaN(postOn.getTime())) return { ok: false, error: 'The date must be a date.' };
    if (postOn < earliest) return { ok: false, error: `Choose a date at least ${MIN_LEAD_DAYS} days ahead, so shops have time to read it.` };
  } else {
    postOn = new Date(now.getTime() + DEFAULT_LEAD_DAYS * 86_400_000);
    postOn.setUTCHours(10, 0, 0, 0);
  }
  return { ok: true, brief: { body, regions: regions.length ? regions : null, postOn: postOn.toISOString() } };
}

export interface BriefShop { retailerId: string; region: string | null; profileId: string | null; optedIn: boolean }

/** Which shops get a post: connected (a profile), and in the brief's regions if it has any. */
export function shopsForBrief(shops: BriefShop[], regions: string[] | null): BriefShop[] {
  return shops.filter((s) => s.profileId && (!regions || (s.region !== null && regions.includes(s.region))));
}

/** The status a shop's campaign post starts in: waiting, unless the shop itself opted in. Never because of hands-off. */
export function startingStatus(shop: Pick<BriefShop, 'optedIn'>): string {
  return shop.optedIn ? PUBLISHABLE : AWAITING_APPROVAL;
}

export interface BriefPostRow { status: string; scheduled_for: string; approved_at?: string | null }
export interface BriefResult { shops: number; accepted: number; declined: number; waiting: number; ignored: number; published: number }

/**
 * Accepted: approved by the shop, booked by its opt-in, or already up.
 * Declined: the shop skipped it. Waiting: not answered, still before its date.
 * Ignored: not answered by its date (it never goes up).
 */
export function briefResult(rows: BriefPostRow[], now: Date = new Date()): BriefResult {
  const r: BriefResult = { shops: rows.length, accepted: 0, declined: 0, waiting: 0, ignored: 0, published: 0 };
  for (const p of rows) {
    if (p.status === 'published') { r.accepted++; r.published++; }
    else if (p.status === PUBLISHABLE) r.accepted++;
    else if (p.status === 'cancelled') r.declined++;
    else if (p.status === AWAITING_APPROVAL) { if (Date.parse(p.scheduled_for) <= now.getTime()) r.ignored++; else r.waiting++; }
    else if (p.approved_at) r.accepted++; // approved, then Google refused it: the shop still said yes
    else r.ignored++;
  }
  return r;
}

/**
 * A campaign post's image, for the publisher: a short-lived private address, only
 * while SHOP_PHOTOS is on (photos are not proven on real Google yet). Never throws;
 * null means the post goes up as text.
 */
export async function campaignImageUrl(db: PhotoDb, storage: PhotoStorage, briefId: string): Promise<string | null> {
  if (!shopPhotosEnabled()) return null;
  try {
    const { data, error } = await db.from('campaign_briefs').select('image_path').eq('id', briefId).limit(1);
    const path = !error && data?.[0]?.image_path;
    if (!path) return null;
    const { data: signed, error: e } = await storage.from(PHOTO_BUCKET).createSignedUrl(path, PUBLISH_URL_SECONDS);
    return e || !signed?.signedUrl ? null : signed.signedUrl;
  } catch { return null; }
}

export interface BriefView { id: string; body: string; regions: string[] | null; postOn: string; by: string; hasImage: boolean; createdAt: string; result: BriefResult }

/** For the console: each brief and how shops answered it. Counts only; no shop is named. */
export async function loadBriefs(db: any, tenantId: string, now: Date = new Date()): Promise<BriefView[]> {
  const { data: briefs, error } = await db.from('campaign_briefs').select('id, body, regions, post_on, created_by_name, image_path, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(20);
  if (error || !briefs?.length) return [];
  const { data: posts } = await db.from('scheduled_posts').select('campaign_brief_id, status, scheduled_for, approved_at').in('campaign_brief_id', briefs.map((b: any) => b.id));
  return briefs.map((b: any) => ({
    id: b.id, body: b.body, regions: b.regions, postOn: b.post_on, by: b.created_by_name, hasImage: !!b.image_path, createdAt: b.created_at,
    result: briefResult((posts || []).filter((p: any) => p.campaign_brief_id === b.id), now),
  }));
}

/** The short email to a shop when a campaign post arrives. CAMPAIGN_POST_EMAILS, off. */
export function campaignPostEmailsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.CAMPAIGN_POST_EMAILS || '').trim().toLowerCase() === 'on';
}

/** Plain text only, to the shop's own address. Says what it is, when, and where to answer it. */
export function campaignPostEmail(p: { postOn: string; optedIn: boolean; homeUrl: string; brandName: string }): { subject: string; text: string } {
  const when = new Date(p.postOn).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' });
  const subject = p.optedIn ? 'A Tarkett campaign post is booked for your listing' : 'A Tarkett campaign post is waiting for you';
  const lines = p.optedIn ? [
    'Hello,',
    `Tarkett has written a post for its shops. You chose to let campaign posts go up without asking, so it is booked to go up on your Google listing on ${when}.`,
    `To read it, change it or stop it, open your Home page:\n${p.homeUrl}`,
  ] : [
    'Hello,',
    `Tarkett has written a post for its shops. It goes up on your Google listing only if you approve it, and it would go up on ${when}.`,
    `To read it, then approve, change or skip it, open your Home page:\n${p.homeUrl}`,
    'If you do nothing, it does not go up.',
  ];
  const text = [...lines, p.brandName].join('\n\n') + '\n';
  return { subject, text };
}
