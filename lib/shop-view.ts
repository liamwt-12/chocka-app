/**
 * The read-only view of a shop's dashboard for people at Stellar Local (/admin/pilot,
 * "View as shop"). What we have stored, never Google live, and never a session as the
 * shop: nothing here can sign in, post, reply, undo or change a setting.
 *
 * STELLAR SHOPS ONLY, twice over: the shop record, and the account behind it. The two can
 * differ (somebody with a Chocka account can use a Stellar link), and Chocka's customers
 * have not been told about this view.
 *
 * THE RECORD COMES FIRST. The privacy notice tells shops we keep a record of each time
 * this is opened, so the line in shop_views is written before any of the dashboard is
 * read, and if it cannot be written nothing is shown. That line is the only write.
 *
 * LEFT OUT, by asking the database only for named columns: the owner's name, email and
 * phone, reviewers' names, and the words of reviews and replies. Posts are shown as written.
 */
import { describeMode, isPaused, switchesInForce } from './automation-mode';
import { addDaysIso, lastReportableDate, totalsFor } from './metrics';
import { describeChange } from './revert';
import { daysHeld, loadShopRows, shopMonths, type ShopMonth } from './shop-figures';
import { automationHeld } from './shop-status';
import { getTenantForRow } from './tenant';

export interface ShopViewDb { from(table: string): any }
export interface ShopView {
  shop: { name: string; city: string | null; connected: boolean; joinedOn: string | null };
  score: { now: number | null; start: number | null; measuredAt: string | null; checks: Array<{ key: string; label: string; score: number; max: number; detail: string }> };
  last28: { from: string; to: string; views: number; calls: number; directions: number; websiteClicks: number; /** Days in the period we do not hold in full: the totals are too low by those. */ missing: number } | null;
  months: ShopMonth[];
  posts: Array<{ content: string; when: string | null; state: string }>;
  changes: Array<{ when: string; what: string; undone: boolean }>;
  /** What the shop chose, and why nothing is going out in spite of it, if nothing is. */
  working: { label: string; posts: boolean; replies: boolean; stopped: string | null };
  opened: { count: number; recent: string[] };
}
export type ShopViewResult = { ok: true; view: ShopView } | { ok: false; status: number; error: string };

const POST_STATE: Record<string, string> = { published: 'Published', awaiting_approval: 'Waiting for the shop to approve', pending_approval: 'Booked', cancelled: 'Cancelled', rejected: 'Turned down by the shop', failed: 'Could not be published' };

/** The rows, or an error that stops the view: a part we could not read is never shown as empty. */
async function read(what: string, query: any): Promise<{ data: any; count: number | null }> {
  const { data, error, count } = await query;
  if (error) throw new Error(`${what}: ${error.message}`);
  return { data, count: count ?? null };
}

export async function openShopView(db: ShopViewDb, retailerId: string, tenantId: string, now: Date = new Date()): Promise<ShopViewResult> {
  const { data: retailer } = await read('shop', db.from('retailers').select('id, name, user_id, connection_status, listing_confirmed_at').eq('id', retailerId).eq('tenant_id', tenantId).maybeSingle());
  if (!retailer) return { ok: false, status: 404, error: 'Shop not found.' };
  if (!retailer.user_id) return { ok: false, status: 400, error: 'This shop is not connected, so it has no dashboard to look at.' };

  const { data: account } = await read('account', db.from('users').select('id, tenants ( slug )').eq('id', retailer.user_id).maybeSingle());
  if (!account || getTenantForRow(account).slug !== 'stellar') return { ok: false, status: 403, error: 'Not opened: the account behind this shop is not a Stellar Local account.' };

  const { error: logError } = await db.from('shop_views').insert({ retailer_id: retailer.id, tenant_id: tenantId, viewed_at: now.toISOString() });
  if (logError) {
    console.error('[shop-view] not opened, the record could not be written:', String(logError.message).slice(0, 160));
    return { ok: false, status: 503, error: 'Not opened: we could not record that it was looked at, and shops are told that we do.' };
  }

  const [{ data: user }, { data: profile }, { data: opened, count }] = await Promise.all([
    read('account', db.from('users').select('id, token_status, auto_post_enabled, auto_reply_enabled, automation_mode, automation_mode_chosen_at, automation_consent_at, automation_consent_version, automation_paused_at, tenants ( slug ), managed_by_user_id, manager:managed_by_user_id ( token_status )').eq('id', retailer.user_id).maybeSingle()),
    read('profile', db.from('profiles').select('id, business_name, city, created_at, google_location_name, audit_score, audit_score_after').eq('user_id', retailer.user_id).maybeSingle()),
    read('record of openings', db.from('shop_views').select('viewed_at', { count: 'exact' }).eq('retailer_id', retailer.id).order('viewed_at', { ascending: false }).limit(5)),
  ]);
  if (!user || !profile) return { ok: false, status: 400, error: 'This shop has not finished connecting, so it has no dashboard to look at.' };

  const [{ data: snaps }, { data: posts }, { data: changes }, rows] = await Promise.all([
    read('score', db.from('score_snapshots').select('measured_at, total, checks').eq('profile_id', profile.id).order('measured_at', { ascending: false }).limit(1)),
    read('posts', db.from('scheduled_posts').select('content, status, scheduled_for, published_at').eq('profile_id', profile.id).order('scheduled_for', { ascending: false }).limit(10)),
    // Not before_value or after_value: those can hold the words of a review reply.
    read('changes', db.from('change_log').select('id, created_at, action, target, source, status, reverted_at').eq('profile_id', profile.id).neq('status', 'failed').neq('source', 'revert').order('created_at', { ascending: false }).limit(20)),
    loadShopRows(db, profile.id, now),
  ]);

  const to = lastReportableDate(now), from = addDaysIso(to, -27);
  const t = totalsFor(rows, from, to);
  // Our permission from Google: the shop's own, or the operator's for a shop we connected (lib/managed-access.ts).
  const manager = Array.isArray(user.manager) ? user.manager[0] : user.manager;
  const connected = !!profile.google_location_name && (user.token_status === 'valid' || (!!user.managed_by_user_id && manager?.token_status === 'valid'));
  // The same tests the publishing job makes, so this never says "on" while everything is held.
  const held = automationHeld(retailer);
  const stopped = !connected ? 'the shop is not connected to Google' : held ?? (isPaused(user) ? 'the shop has pressed Pause' : null);
  return {
    ok: true,
    view: {
      shop: { name: profile.business_name || retailer.name, city: profile.city ?? null, connected, joinedOn: profile.created_at ?? null },
      score: {
        now: profile.audit_score_after ?? profile.audit_score ?? null, start: profile.audit_score ?? null,
        measuredAt: snaps?.[0]?.measured_at ?? null,
        checks: (snaps?.[0]?.checks || []).map((c: any) => ({ key: c.key, label: c.label, score: c.score, max: c.max, detail: c.detail })),
      },
      last28: t.daysWithData ? { from, to, views: t.views, calls: t.calls, directions: t.directions, websiteClicks: t.websiteClicks, missing: 28 - daysHeld(rows, from, to) } : null,
      months: shopMonths(rows, now),
      posts: (posts || []).map((p: any) => ({ content: p.content || '', when: p.published_at ?? p.scheduled_for ?? null, state: POST_STATE[p.status] ?? String(p.status) })),
      changes: (changes || []).map((c: any) => ({ when: c.created_at, what: describeChange({ ...c, before_value: null, after_value: null }).what, undone: !!c.reverted_at })),
      working: { label: describeMode(user).label, ...switchesInForce(user), stopped },
      opened: { count: count ?? (opened || []).length, recent: (opened || []).map((o: any) => o.viewed_at) },
    },
  };
}
