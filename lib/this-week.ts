/**
 * "This week for you": three plain lines on a Stellar shop's Home about what we
 * really did on its listing in the last seven days (THIS_WEEK_CARD, off).
 *
 * Only facts from the change log, the record of every write we make on Google:
 * posts that went up, replies that were posted, and listing changes still in
 * place (not undone, not an undo). Nothing is estimated and nothing is invented. A quiet week says so.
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

/**
 * The facts for the seven days before `now`, from the change log: every post, reply
 * and listing change we make on Google goes through it (lib/change-log.ts), including
 * the replies a shop approves while it is being set up. Applied writes only, never an
 * undo, and nothing that has since been undone. Throws if the read fails.
 */
export async function loadWeekFacts(db: { from(table: string): any }, profileId: string, now: Date = new Date()): Promise<WeekFacts> {
  const toIso = now.toISOString();
  const fromIso = new Date(now.getTime() - WEEK_DAYS * 86_400_000).toISOString();
  const { data, error } = await db.from('change_log').select('action, target').eq('profile_id', profileId).eq('status', 'applied')
    .neq('source', 'revert').is('reverted_at', null).gte('created_at', fromIso).lt('created_at', toIso);
  if (error) throw new Error(`could not read the change log: ${error.message}`);
  const rows = (data || []) as Array<{ action: string; target: string | null }>;
  const listingChanges: string[] = [];
  for (const row of rows) if (row.action === 'update_location') for (const f of maskFields(row.target || '')) if (FIELD_WORDS[f]) listingChanges.push(FIELD_WORDS[f]);
  return { posts: rows.filter((r) => r.action === 'create_post').length, replies: rows.filter((r) => r.action === 'reply_review').length, listingChanges };
}
