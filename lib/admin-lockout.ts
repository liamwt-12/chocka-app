/**
 * A lockout on failed admin sign-ins (release 8). Every admin API checks the password
 * through adminAuthorized(), which refuses, before even comparing the password:
 *   - an address with PER_IP_MAX failures in the last PER_IP_MINUTES, and
 *   - everyone, once GLOBAL_MAX failures have arrived in the last GLOBAL_MINUTES
 *     (guessing spread across many addresses). The cost: someone hammering the admin
 *     can keep the real admin out until the hour has passed.
 * The answer is the same 401 whether the password was wrong or the caller is locked
 * out, so the lockout gives nothing away. Only a keyed hash of the address is stored
 * (table admin_auth_failures), never the address or anything typed.
 * If the table cannot be read (the migration not applied), the password check still
 * runs and the problem is logged: the launch check shows the missing migration.
 */
import { createHash, createHmac } from 'crypto';
import { verifyAdminAuth } from './pilot';

export const PER_IP_MAX = 10;
export const PER_IP_MINUTES = 15;
export const GLOBAL_MAX = 100;
export const GLOBAL_MINUTES = 60;
const TABLE = 'admin_auth_failures';

interface Db { from(table: string): any }
interface Req { headers: { get(name: string): string | null } }

export function clientAddress(request: Req): string {
  const nf = request.headers.get('x-nf-client-connection-ip');
  if (nf && nf.trim()) return nf.trim();
  const fwd = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return fwd || 'unknown';
}

export function addressHash(address: string, secret: string | undefined = process.env.SESSION_SECRET): string {
  return secret
    ? createHmac('sha256', secret).update(`admin-ip:${address}`).digest('hex').slice(0, 32)
    : createHash('sha256').update(`admin-ip:${address}`).digest('hex').slice(0, 32);
}

export async function lockedOut(db: Db, ipHash: string, now: Date = new Date()): Promise<boolean> {
  const since = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const mine = await db.from(TABLE).select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', since(PER_IP_MINUTES));
  if (mine.error) throw new Error(mine.error.message);
  if ((mine.count || 0) >= PER_IP_MAX) return true;
  const all = await db.from(TABLE).select('id', { count: 'exact', head: true }).gte('created_at', since(GLOBAL_MINUTES));
  if (all.error) throw new Error(all.error.message);
  return (all.count || 0) >= GLOBAL_MAX;
}

export async function recordFailure(db: Db, ipHash: string, now: Date = new Date()): Promise<void> {
  const ins = await db.from(TABLE).insert({ ip_hash: ipHash, created_at: now.toISOString() });
  if (ins.error) console.error('[admin-lockout] could not record a failed sign-in:', ins.error.message);
  // Keep the table small: nothing older than a day is needed.
  await db.from(TABLE).delete().lt('created_at', new Date(now.getTime() - 86_400_000).toISOString());
}

/** The one admin password check: the lockout first, then the password. */
export async function adminAuthorized(request: Req, db: Db, expected: string | undefined = process.env.ADMIN_PASSWORD, now: Date = new Date()): Promise<boolean> {
  const ipHash = addressHash(clientAddress(request));
  try {
    if (await lockedOut(db, ipHash, now)) {
      console.warn('[admin-lockout] refused: too many failed admin sign-ins');
      return false;
    }
  } catch (e: any) {
    console.error('[admin-lockout] lockout unavailable, checking the password only:', e?.message || e);
  }
  const ok = verifyAdminAuth(request.headers.get('authorization'), expected);
  if (!ok) {
    try { await recordFailure(db, ipHash, now); } catch (e: any) { console.error('[admin-lockout] could not record a failed sign-in:', e?.message || e); }
  }
  return ok;
}
