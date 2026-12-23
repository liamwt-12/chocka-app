/**
 * A shop's first score, without anybody having to press "Look at my listing".
 *
 * STELLAR ONLY. Chocka's shops are scored by the last step of their setup, as before.
 *
 * WHAT IT DOES TO GOOGLE: reads. Never a post, a reply or an edit.
 * WHAT IT WRITES: the score on the shop's profile, and one row of score history.
 * Only where there is no score yet, checked again by the database as it writes,
 * so a score that exists (or arrives while this is reading) is never replaced.
 *
 * WHEN: the "you're connected" page asks for it (POST /api/connected), which is
 * after the shop has been saved. The page does not wait for it and is never told
 * how it went. It never throws, and gives up after FIRST_SCORE_WAIT_MS.
 *
 * NO GUESSING: if any part of the listing the score is made from cannot be read,
 * nothing is written (lib/presence-score.ts). The button on Home still works.
 */
import { refreshAccessToken } from './google';
import { decryptSecret, userTokenAad } from './secrets';
import { resolveAccess, MANAGER_EMBED } from './managed-access';
import { getTenantForRow } from './tenant';
import { livePresenceScore } from './presence-score';
import { recordScoreSnapshot, snapshotRow } from './score-snapshots';
import type { AuditResult } from './audit';

export const FIRST_SCORE_WAIT_MS = 15_000;
/** "On connect" means the listing was saved this recently. Older shops wait for a person (the admin page). */
export const JUST_CONNECTED_MS = 60 * 60_000;

export type FirstScore =
  | { status: 'saved' | 'dry_run'; score: number; audit: AuditResult; wouldWrite: { profile: { audit_score: number; audit_score_after: number }; history: ReturnType<typeof snapshotRow> }; historySaved?: boolean }
  | { status: 'not_stellar' | 'no_listing' | 'already_scored' | 'not_just_connected' }
  | { status: 'different'; score: number }
  | { status: 'failed'; why: string };

interface Db { from(table: string): any }

/**
 * Save a score "Look at my listing" has just measured as the shop's first, with its
 * history row, but only if there is still no first score and it is still the same
 * listing. The database decides, so of two measurements at once only one is kept.
 */
export async function saveFirstScore(db: Db, profile: { id: string; tenant_id: string | null; google_location_name: string }, audit: AuditResult): Promise<{ saved: boolean; error?: string }> {
  const { data, error } = await db.from('profiles').update({ audit_score: audit.score, audit_score_after: audit.score })
    .eq('id', profile.id).eq('google_location_name', profile.google_location_name).is('audit_score', null).select('id');
  if (error) return { saved: false, error: String(error.message) };
  if (!data?.length) return { saved: false };
  await recordScoreSnapshot(db, profile.id, profile.tenant_id, audit, 'connect');
  return { saved: true };
}
export interface FirstScoreOptions {
  /** False looks and reports only. Nothing is written anywhere. */
  write: boolean;
  /** Only a shop whose listing was saved in the last hour. */
  justConnected?: boolean;
  /** Write only if the score still comes out as this: what the person was shown. */
  expected?: number;
  now?: Date;
  waitMs?: number;
}

export async function firstScore(db: Db, userId: string, opts: FirstScoreOptions): Promise<FirstScore> {
  try {
    const { data: user, error } = await db.from('users')
      .select(`id, google_refresh_token, token_status, managed_by_user_id, tenants ( slug ), ${MANAGER_EMBED}`).eq('id', userId).maybeSingle();
    if (error) throw new Error(`could not read the account: ${error.message}`);
    if (!user || getTenantForRow(user).slug !== 'stellar') return { status: 'not_stellar' };

    const { data: profile, error: profileError } = await db.from('profiles')
      .select('id, tenant_id, created_at, google_location_name, google_account_id, audit_score, audit_score_after').eq('user_id', userId).maybeSingle();
    if (profileError) throw new Error(`could not read the profile: ${profileError.message}`);
    if (!profile?.google_location_name) return { status: 'no_listing' };
    if (profile.audit_score != null || profile.audit_score_after != null) return { status: 'already_scored' };
    const now = opts.now ?? new Date();
    if (opts.justConnected && !(now.getTime() - Date.parse(profile.created_at) <= JUST_CONNECTED_MS)) return { status: 'not_just_connected' };

    const access = resolveAccess(user);
    if (!access.ok) throw new Error(`no Google access: ${access.reason}`);
    const audit = await within(opts.waitMs ?? FIRST_SCORE_WAIT_MS, async () => {
      const token = await refreshAccessToken(decryptSecret(access.encryptedToken, userTokenAad(access.aadUserId)));
      return livePresenceScore(token, profile.google_location_name, profile.google_account_id);
    });

    const score = audit.score;
    const wouldWrite = { profile: { audit_score: score, audit_score_after: score }, history: snapshotRow(profile.id, profile.tenant_id, audit, 'connect', now) };
    if (!opts.write) return { status: 'dry_run', score, audit, wouldWrite };
    if (opts.expected !== undefined && opts.expected !== score) return { status: 'different', score };

    // Still no score, and still the same listing: the shop may have pressed the button, or changed listing, meanwhile.
    const { data: won, error: writeError } = await db.from('profiles').update(wouldWrite.profile)
      .eq('id', profile.id).eq('google_location_name', profile.google_location_name).is('audit_score', null).is('audit_score_after', null).select('id');
    if (writeError) throw new Error(`could not save the score: ${writeError.message}`);
    if (!won?.length) return { status: 'already_scored' };
    const historySaved = await recordScoreSnapshot(db, profile.id, profile.tenant_id, audit, 'connect', now);
    return { status: 'saved', score, audit, wouldWrite, historySaved };
  } catch (e: any) {
    return { status: 'failed', why: String(e?.message || e).slice(0, 160) };
  }
}

/** The answer, or an error once the time is up. A late answer is dropped, so nothing is written after giving up. */
async function within<T>(ms: number, job: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([job(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`gave up after ${ms} ms`)), ms); })]);
  } finally { clearTimeout(timer); }
}
