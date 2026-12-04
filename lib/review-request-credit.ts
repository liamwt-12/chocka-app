/**
 * What a shop (and, added up, Tarkett) is told about its review requests (release 7).
 * Honest by construction: Google does not say who wrote a review or why, and we keep
 * no customer names, so no review is ever credited to a request. We say what we know:
 * how many were asked, how many times the send's link was opened (per send, never per
 * customer), and how many new reviews arrived in the 14 days after, against the shop's
 * usual number in 14 days (its average over the 90 days before). Never "we generated".
 */
export const AFTER_DAYS = 14;
export const USUAL_DAYS = 90;
/** Network totals are given only from this many shops up (as everywhere else). */
export const MIN_SHOPS_FOR_NETWORK = 3;
const DAY = 86_400_000;

export interface SendRow { batch_id: string; retailer_id: string; sent_at: string; asked: number; clicks: number }
export interface SendCredit {
  sentAt: string; asked: number; opened: number;
  /** The 14 days after have passed, so the count of new reviews is final. */
  complete: boolean;
  newReviews: number;
  /** The shop's usual number of new reviews in 14 days, from the 90 days before. */
  usual: number;
}

export function creditFor(send: Pick<SendRow, 'sent_at' | 'asked' | 'clicks'>, reviewDates: string[], now: Date = new Date()): SendCredit {
  const t = Date.parse(send.sent_at);
  const end = t + AFTER_DAYS * DAY, start = t - USUAL_DAYS * DAY;
  let after = 0, before = 0;
  for (const d of reviewDates) {
    const x = Date.parse(d);
    if (x >= t && x < end) after++;
    else if (x >= start && x < t) before++;
  }
  return { sentAt: send.sent_at, asked: send.asked, opened: send.clicks, complete: now.getTime() >= end, newReviews: after, usual: Math.round((before * AFTER_DAYS / USUAL_DAYS) * 10) / 10 };
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' });
const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
function usualWords(u: number): string {
  if (u < 0.5) return 'You usually get fewer than one in 14 days.';
  return `You usually get about ${Math.round(u)} in 14 days.`;
}

/** The shop's words for one send. */
export function creditLines(c: SendCredit): string[] {
  const lines = [`${day(c.sentAt)}: you asked ${n(c.asked, 'customer', 'customers')}. The review page was opened ${n(c.opened, 'time', 'times')}.`];
  lines.push(c.complete
    ? `In the 14 days after, ${n(c.newReviews, 'new review', 'new reviews')} arrived on Google. ${usualWords(c.usual)}`
    : `New reviews are counted for 14 days, until ${day(new Date(Date.parse(c.sentAt) + AFTER_DAYS * DAY).toISOString())}. So far: ${n(c.newReviews, 'new review', 'new reviews')}.`);
  return lines;
}

/** Said once, under the list: why "opened" can be a little high. */
export const OPENED_NOTE = 'Some email systems open links to check them before a customer sees the email, so "opened" can be a little high. Google does not tell anyone who wrote a review, so we never say a review came from your ask.';

export interface NetworkCredit { shops: number; sends: number; asked: number; opened: number; newReviews: number; usual: number }

/** Added up across shops, for Tarkett: only finished sends, and only from MIN_SHOPS_FOR_NETWORK shops up. */
export function networkCredit(perShop: Array<{ retailerId: string; credits: SendCredit[] }>, minShops: number = MIN_SHOPS_FOR_NETWORK): NetworkCredit | null {
  const shops = perShop.map((s) => ({ ...s, credits: s.credits.filter((c) => c.complete) })).filter((s) => s.credits.length);
  if (shops.length < minShops) return null;
  const all = shops.flatMap((s) => s.credits);
  const sum = (f: (c: SendCredit) => number) => all.reduce((a, c) => a + f(c), 0);
  return { shops: shops.length, sends: all.length, asked: sum((c) => c.asked), opened: sum((c) => c.opened), newReviews: sum((c) => c.newReviews), usual: Math.round(sum((c) => c.usual) * 10) / 10 };
}

interface Db { from(table: string): any }

/** One shop's sends in the last 180 days, each with its credit. Reads only. */
export async function loadShopCredit(db: Db, retailerId: string, profileId: string | null, now: Date = new Date()): Promise<SendCredit[]> {
  const since = new Date(now.getTime() - 180 * DAY).toISOString();
  const { data: sends, error } = await db.from('review_request_sends').select('batch_id, retailer_id, sent_at, asked, clicks').eq('retailer_id', retailerId).gte('sent_at', since).order('sent_at', { ascending: false }).limit(50);
  if (error) throw new Error(`could not read the sends: ${error.message}`);
  if (!sends?.length || !profileId) return (sends || []).map((s: SendRow) => creditFor(s, [], now));
  const from = new Date(Math.min(...sends.map((s: SendRow) => Date.parse(s.sent_at))) - USUAL_DAYS * DAY).toISOString();
  const { data: reviews, error: rErr } = await db.from('reviews').select('review_date').eq('profile_id', profileId).gte('review_date', from).limit(5000);
  if (rErr) throw new Error(`could not read the reviews: ${rErr.message}`);
  const dates = (reviews || []).map((r: any) => r.review_date).filter(Boolean);
  return sends.filter((s: SendRow) => s.asked > 0).map((s: SendRow) => creditFor(s, dates, now));
}
