/**
 * The short link in a review request (release 7). One link per send, shared by every
 * email in that send: the five stars and the button all use it. Opening it adds one
 * to that send's count and goes straight on to the same Google review page. It reads
 * nothing else from the address, so no rating can be passed, captured or routed on.
 * Per send, never per customer: nobody can tell which customer opened it.
 */
import { createHmac, timingSafeEqual } from 'crypto';

const GOOGLE_REVIEW = 'https://search.google.com/local/writereview?placeid=';
function secret(): string | null { return process.env.SESSION_SECRET || process.env.CANCEL_HASH_SECRET || null; }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sign = (batchId: string, key: string) => createHmac('sha256', key).update(`review-click:${batchId}`).digest('hex').slice(0, 20);

/** "<send id>.<signature>": a made-up or altered link is refused before anything is counted. */
export function clickToken(batchId: string, key: string | null = secret()): string | null {
  return key && UUID.test(batchId) ? `${batchId}.${sign(batchId, key)}` : null;
}
export function verifyClickToken(token: unknown, key: string | null = secret()): string | null {
  const [id, sig] = String(token || '').split('.');
  if (!key || !id || !sig || !UUID.test(id)) return null;
  const want = sign(id, key);
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? id.toLowerCase() : null;
}
export function clickLink(appUrl: string, batchId: string): string | null {
  const t = clickToken(batchId);
  return t ? `${appUrl}/r/${t}` : null;
}
/** Only ever a Google review page: anything else stored is never followed. */
export function isGoogleReviewLink(link: unknown): link is string {
  return typeof link === 'string' && link.startsWith(GOOGLE_REVIEW) && /^[A-Za-z0-9_-]+$/.test(link.slice(GOOGLE_REVIEW.length));
}
