/**
 * The monthly report on the web: one shop, one month, read only.
 *
 * NEW (brand rebuild, Nov 2026). Before this the report existed only as the email
 * sent by app/api/cron/monthly-report. The figures here are gathered the same way
 * as that email (same tables, same month boundaries, the same 20-day rule, the same
 * plain-words helpers), but the cron itself is not changed.
 *
 * The score is the CONNECTED score as stored: profiles.audit_score (when the shop
 * connected) and audit_score_after (the latest measurement). The email measures a
 * fresh score at send time and does not store it, so the two can differ by a few
 * points; the page says "latest measurement" for that reason.
 */
import { loadMetricRows, totalsFor, type MetricTotals } from './metrics';
import { whatWeDid, whatChanged, chooseComparison, plainSummaryEnabled, type ComparedWith } from './report-narrative';
import { loadNarrativeFacts } from './report-narrative-data';
import { sameMonthLastYear, hasFigures } from './year-on-year';

/** Same rule as the email: a month with fewer stored days shows no figures rather than a partial one. */
export const MIN_DAYS_FOR_MONTHLY_FIGURES = 20;

export interface ReportDb { from(table: string): any }

const KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** First and last day of a month, as YYYY-MM-DD. */
export function monthRange(key: string): { from: string; to: string } | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${key}-01`, to: `${key}-${String(last).padStart(2, '0')}` };
}

export function monthName(key: string): string {
  const r = monthRange(key);
  return r ? new Date(`${r.from}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : key;
}

const keyOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/**
 * The months a shop can open, newest first, up to last month, at most twelve.
 * They start one month BEFORE the shop connected: the email cron covers the previous
 * month whenever it runs, so a shop that connects on the 1st, before that day's run,
 * is sent a report for the month before it joined, and its button must open a page.
 */
export function reportMonths(connectedAt: string | null | undefined, now: Date = new Date()): string[] {
  if (!connectedAt || Number.isNaN(Date.parse(connectedAt))) return [];
  const start = new Date(connectedAt);
  const firstFull = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
  const out: string[] = [];
  let cur = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  while (cur >= firstFull && out.length < 12) { out.push(keyOf(cur)); cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - 1, 1)); }
  return out;
}

/** When the first report arrives: the 1st of the month after the one the shop connected in. */
export function firstReportDate(connectedAt: string | null | undefined): string | null {
  if (!connectedAt || Number.isNaN(Date.parse(connectedAt))) return null;
  const s = new Date(connectedAt);
  const d = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1));
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

type Fig = Pick<MetricTotals, 'views' | 'calls' | 'directions' | 'websiteClicks'>;
const pick = (t: MetricTotals): Fig => ({ views: t.views, calls: t.calls, directions: t.directions, websiteClicks: t.websiteClicks });

export interface MonthReport {
  month: string;
  monthName: string;
  posts: number;
  replies: number;
  /** Null when Google has not given enough days for this month. */
  figures: Fig | null;
  /** The month before, for "x in September", when it is complete enough. */
  previous: { month: string; monthName: string; figures: Fig } | null;
  /** One plain sentence from the figures above. */
  summary: string;
  /** The plain-words lists, only while MONTHLY_REPORT_PLAIN_SUMMARY is on (as for the email). */
  did: string[];
  changed: string[];
  comparedWith: ComparedWith | null;
}

/** One sentence, from facts the report already states. No claim about why anything moved. */
export function reportSummary(name: string, posts: number, replies: number, f: Fig | null): string {
  const n = (c: number, one: string, many: string) => `${c.toLocaleString('en-GB')} ${c === 1 ? one : many}`;
  const work = posts || replies
    ? `In ${name} we put ${n(posts, 'post', 'posts')} on your Google listing and replied to ${n(replies, 'review', 'reviews')}.`
    : `In ${name} we did not post or reply on your Google listing.`;
  if (!f) return `${work} Google has not given us a full month of figures yet.`;
  return `${work} You were seen ${n(f.views, 'time', 'times')} on Google. From your listing, ${n(f.calls, 'person', 'people')} called you, ${n(f.websiteClicks, 'person', 'people')} went to your website and ${n(f.directions, 'person', 'people')} asked for directions.`;
}

/**
 * Replies we posted on a listing between two times, from the change log: every
 * reply goes through it (lib/change-log.ts), including the ones a shop approves
 * while it is being set up, which never reach the review_replies table. Applied
 * replies only, never an undo, nothing since undone. If the change log cannot be
 * read, the old review_replies count is used, so the figure is never worse than before.
 */
export async function repliesPosted(db: ReportDb, profileId: string, fromIso: string, toIso: string): Promise<number> {
  const r = await db.from('change_log').select('id', { count: 'exact', head: true }).eq('profile_id', profileId).eq('action', 'reply_review')
    .eq('status', 'applied').neq('source', 'revert').is('reverted_at', null).gte('created_at', fromIso).lt('created_at', toIso);
  if (!r.error) return r.count || 0;
  console.error('[report] change log unreadable, counting replies the old way:', r.error.message);
  const old = await db.from('review_replies').select('id, reviews!inner(profile_id)', { count: 'exact', head: true })
    .eq('reviews.profile_id', profileId).eq('status', 'published').gte('published_at', fromIso).lt('published_at', toIso);
  return old.count || 0;
}

export async function loadMonthReport(db: ReportDb, user: { auto_post_enabled?: boolean; auto_reply_enabled?: boolean }, profileId: string, key: string): Promise<MonthReport | null> {
  const r = monthRange(key);
  if (!r) return null;
  const fromIso = `${r.from}T00:00:00.000Z`;
  const next = new Date(`${r.from}T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1);
  const toIso = next.toISOString();

  // Exactly the email's two counts (for Stellar, the email counts replies the same way).
  const { count: posts } = await db.from('scheduled_posts').select('id', { count: 'exact', head: true })
    .eq('profile_id', profileId).eq('status', 'published').gte('published_at', fromIso).lt('published_at', toIso);
  const replies = await repliesPosted(db, profileId, fromIso, toIso);

  const totals = totalsFor(await loadMetricRows(db, profileId, r.from, r.to), r.from, r.to);
  const enough = totals.daysWithData >= MIN_DAYS_FOR_MONTHLY_FIGURES;
  const figures = enough ? pick(totals) : null;

  const prevKey = keyOf(new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 2, 1)));
  const pr = monthRange(prevKey)!;
  const prevTotals = totalsFor(await loadMetricRows(db, profileId, pr.from, pr.to), pr.from, pr.to);
  const previous = prevTotals.daysWithData >= MIN_DAYS_FOR_MONTHLY_FIGURES ? { month: prevKey, monthName: monthName(prevKey), figures: pick(prevTotals) } : null;

  let did: string[] = []; let changed: string[] = []; let comparedWith: ComparedWith | null = null;
  if (plainSummaryEnabled()) {
    const facts = await loadNarrativeFacts(db, profileId, fromIso, toIso);
    did = whatWeDid({ postsPublished: posts || 0, repliesPosted: replies || 0, ...facts, postsOn: !!user.auto_post_enabled, repliesOn: !!user.auto_reply_enabled })
      .map((s) => s.replace(/your dashboard/g, 'your home page'));
    const daysIn = (iso: string) => Number(iso.slice(8, 10));
    const yearAgo = sameMonthLastYear(r.from);
    const yearAgoTotals = totalsFor(await loadMetricRows(db, profileId, yearAgo.from, yearAgo.to), yearAgo.from, yearAgo.to);
    const compare = chooseComparison(
      totals.daysWithData >= daysIn(r.to) - 2,
      { complete: hasFigures(yearAgoTotals, yearAgo.days - 2), figures: yearAgoTotals },
      { complete: prevTotals.daysWithData >= daysIn(pr.to) - 2, figures: prevTotals },
    );
    changed = whatChanged(enough ? totals : null, compare ? compare.before : null, compare?.comparedWith);
    comparedWith = compare?.comparedWith ?? null;
  }

  const name = monthName(key);
  return { month: key, monthName: name, posts: posts || 0, replies: replies || 0, figures, previous, summary: reportSummary(name, posts || 0, replies || 0, figures), did, changed, comparedWith };
}
