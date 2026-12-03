/**
 * One shop's place in the score league, for its own Home (SCORE_LEAGUE, off).
 * Reads the same records and makes the same live decision as the console
 * (lib/console-data.ts), then returns only this shop's own words: never the table,
 * never another shop's name or score. Reads only; throws if a read fails.
 */
import { shopStatus, STATUS_USER_COLUMNS, type StatusInvite } from './shop-status';
import { MANAGER_EMBED } from './managed-access';
import { LEAGUE_RETAILER_COLUMNS } from './console-data';
import { scoreLeague, shopPlace, leagueEligible, type LeagueShop, type ShopPlace } from './score-league';

interface Db { from(table: string): any }

export async function loadShopPlace(db: Db, tenantId: string, retailerId: string, now: Date = new Date()): Promise<ShopPlace> {
  const must = <T,>(r: { data?: T | null; error?: { message: string } | null }, what: string): T => { if (r.error) throw new Error(`could not read ${what}: ${r.error.message}`); return (r.data ?? []) as T; };
  const rows = must<any[]>(await db.from('retailers').select(LEAGUE_RETAILER_COLUMNS).eq('tenant_id', tenantId), 'the shops');
  const ids = rows.map((r) => r.id);
  const userIds = rows.map((r) => r.user_id).filter(Boolean);
  const invites = ids.length ? must<any[]>(await db.from('retailer_invites').select('id, retailer_id, status, expires_at, created_at, accepted_at, opened_at').in('retailer_id', ids), 'the invitations') : [];
  const users = userIds.length ? must<any[]>(await db.from('users').select(`id, google_refresh_token, token_status, token_invalid_at, managed_by_user_id, ${STATUS_USER_COLUMNS}, ${MANAGER_EMBED}, profiles ( id, google_location_name )`).in('id', userIds), 'the accounts') : [];
  const userById = new Map<string, any>(users.map((u) => [u.id, u]));
  const shops: LeagueShop[] = [];
  for (const r of rows) {
    const user = r.user_id ? userById.get(r.user_id) ?? null : null;
    const profile = user?.profiles?.[0];
    if (!profile?.google_location_name) continue;
    const full = shopStatus(r, user, invites.filter((i) => i.retailer_id === r.id) as StatusInvite[], now);
    const held = r.connection_status && ['check_listing', 'waiting_google'].includes(r.connection_status) && !(r.connection_status === 'check_listing' && r.listing_confirmed_at) ? r.connection_status : null;
    shops.push({ retailerId: r.id, profileId: profile.id, name: r.name, town: r.town, eligible: leagueEligible(full.live, held) });
  }
  const profileIds = shops.filter((s) => s.eligible).map((s) => s.profileId);
  const snaps = profileIds.length ? must<any[]>(await db.from('score_snapshots').select('profile_id, measured_at, total').in('profile_id', profileIds).lte('measured_at', now.toISOString()), 'the scores') : [];
  const league = scoreLeague(shops, snaps.map((x) => ({ profileId: x.profile_id, measuredAt: x.measured_at, total: x.total })), now);
  return shopPlace(league, retailerId);
}
