/**
 * "This week for you": three plain lines on a Stellar shop's Home about what we
 * really did on its listing in the last seven days (THIS_WEEK_CARD, off).
 *
 * Only facts from the same records as the monthly report: posts that went up,
 * replies that were posted, and listing changes still in place (not undone, not
 * an undo). Nothing is estimated and nothing is invented. A quiet week says so.
 * If anything cannot be read, there is no card rather than a wrong one.
 */
import { maskFields } from './change-log';

export function thisWeekEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.THIS_WEEK_CARD || '').trim().toLowerCase() === 'on';
}

export const WEEK_DAYS = 7;
const FIELD_WORDS: Record<string, string> = { profile: 'description', serviceItems: 'services', categories: 'categories', regularHours: 'opening hours', specialHours: 'holiday hours', websiteUri: 'website' };

export interface WeekFacts { posts: number; replies: number; listingChanges: string[] }
export interface WeekCard { quiet: boolean; lines: string[] }

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The words, from the facts. Pure. */
export function weekCard(f: WeekFacts): WeekCard {
  const fields = Array.from(new Set(f.listingChanges));
  if (!f.posts && !f.replies && !fields.length) {
    return { quiet: true, lines: ['A quiet week. We did not post, reply to a review or change anything on your listing.'] };
  }
  return {
    quiet: false,
    lines: [
      f.posts ? `We put ${f.posts} post${f.posts === 1 ? '' : 's'} on your Google listing.` : 'No post went up on your listing.',
      f.replies ? `We replied to ${f.replies} review${f.replies === 1 ? '' : 's'}.` : 'We did not reply to any reviews.',
      fields.length ? `We changed your ${list(fields)} on Google.` : 'Nothing else on your listing changed.',
    ],
  };
}

/** The facts for the seven days before `now`. Throws if any read fails. */
export async function loadWeekFacts(db: { from(table: string): any }, profileId: string, now: Date = new Date()): Promise<WeekFacts> {
  const toIso = now.toISOString();
  const fromIso = new Date(now.getTime() - WEEK_DAYS * 86_400_000).toISOString();
  const must = <T,>(r: { data?: T | null; count?: number | null; error?: { message: string } | null }, what: string) => { if (r.error) throw new Error(`could not read ${what}: ${r.error.message}`); return r; };
  const posts = must(await db.from('scheduled_posts').select('id', { count: 'exact', head: true })
    .eq('profile_id', profileId).eq('status', 'published').gte('published_at', fromIso).lt('published_at', toIso), 'posts');
  const replies = must(await db.from('review_replies').select('id, reviews!inner(profile_id)', { count: 'exact', head: true })
    .eq('reviews.profile_id', profileId).eq('status', 'published').gte('published_at', fromIso).lt('published_at', toIso), 'replies');
  const log = must(await db.from('change_log').select('target').eq('profile_id', profileId).eq('action', 'update_location').eq('status', 'applied')
    .neq('source', 'revert').is('reverted_at', null).gte('created_at', fromIso).lt('created_at', toIso), 'the change log').data as any[] | null;
  const listingChanges: string[] = [];
  for (const row of log || []) for (const f of maskFields(row.target || '')) if (FIELD_WORDS[f]) listingChanges.push(FIELD_WORDS[f]);
  return { posts: posts.count || 0, replies: replies.count || 0, listingChanges };
}
