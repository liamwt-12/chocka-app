import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { adminAuthorized, addressHash, clientAddress, PER_IP_MAX, GLOBAL_MAX } from './admin-lockout';
import { settingChecks, SCHEMA_PROBES } from './readiness';

/** A fake admin_auth_failures table that understands the few calls the lockout makes. */
function fakeDb(rows: Array<{ ip_hash: string; created_at: string }> = [], broken = false) {
  const db: any = { rows, inserts: 0 };
  db.from = () => {
    const q: any = { f: {} as any };
    q.select = () => q; q.eq = (k: string, v: any) => { q.f.eq = [k, v]; return q; }; q.gte = (_k: string, v: string) => { q.f.gte = v; return q; };
    q.lt = (_k: string, v: string) => { db.rows = db.rows.filter((r: any) => r.created_at >= v); return Promise.resolve({ error: null }); };
    q.delete = () => q;
    q.insert = (row: any) => { db.rows.push(row); db.inserts++; return Promise.resolve({ error: null }); };
    q.then = (res: any) => res(broken ? { error: { message: 'relation does not exist' } } : {
      count: db.rows.filter((r: any) => (!q.f.eq || r[q.f.eq[0]] === q.f.eq[1]) && (!q.f.gte || r.created_at >= q.f.gte)).length, error: null });
    return q;
  };
  return db;
}
const req = (password: string, ip = '203.0.113.7') => ({ headers: { get: (k: string) => ({ authorization: `Bearer ${password}`, 'x-nf-client-connection-ip': ip } as any)[k.toLowerCase()] ?? null } });
const NOW = new Date('2026-12-10T12:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();

describe('the lockout on failed admin sign-ins', () => {
  it('lets the right password in and records nothing', async () => {
    const db = fakeDb();
    expect(await adminAuthorized(req('right-password'), db, 'right-password', NOW)).toBe(true);
    expect(db.inserts).toBe(0);
  });
  it('records each wrong password, as a hash of the address only', async () => {
    vi.stubEnv('SESSION_SECRET', 's'.repeat(32));
    const db = fakeDb();
    expect(await adminAuthorized(req('wrong'), db, 'right-password', NOW)).toBe(false);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].ip_hash).toBe(addressHash('203.0.113.7'));
    expect(JSON.stringify(db.rows)).not.toMatch(/203\.0\.113\.7|wrong/);
    vi.unstubAllEnvs();
  });
  it(`after ${PER_IP_MAX} failures in 15 minutes from one address, even the right password is refused there, and not elsewhere`, async () => {
    const h = addressHash('203.0.113.7');
    const db = fakeDb(Array.from({ length: PER_IP_MAX }, () => ({ ip_hash: h, created_at: ago(5) })));
    expect(await adminAuthorized(req('right-password'), db, 'right-password', NOW)).toBe(false);
    expect(await adminAuthorized(req('right-password', '198.51.100.9'), db, 'right-password', NOW)).toBe(true);
  });
  it('failures older than 15 minutes no longer count for that address', async () => {
    const h = addressHash('203.0.113.7');
    const db = fakeDb(Array.from({ length: PER_IP_MAX }, () => ({ ip_hash: h, created_at: ago(20) })));
    expect(await adminAuthorized(req('right-password'), db, 'right-password', NOW)).toBe(true);
  });
  it(`after ${GLOBAL_MAX} failures in an hour from anywhere, everyone is refused until the hour has passed`, async () => {
    const db = fakeDb(Array.from({ length: GLOBAL_MAX }, (_, i) => ({ ip_hash: `h${i}`.padEnd(32, '0'), created_at: ago(30) })));
    expect(await adminAuthorized(req('right-password', '198.51.100.9'), db, 'right-password', NOW)).toBe(false);
    const later = new Date(NOW.getTime() + 31 * 60_000);
    expect(await adminAuthorized(req('right-password', '198.51.100.9'), db, 'right-password', later)).toBe(true);
  });
  it('if the table cannot be read, the password is still checked (and the launch check shows the missing table)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await adminAuthorized(req('right-password'), fakeDb([], true), 'right-password', NOW)).toBe(true);
    expect(await adminAuthorized(req('wrong'), fakeDb([], true), 'right-password', NOW)).toBe(false);
    expect(SCHEMA_PROBES.some((p) => p.table === 'admin_auth_failures')).toBe(true);
  });
  it('reads the address Netlify gives, then the first forwarded address', () => {
    expect(clientAddress({ headers: { get: (k: string) => (k === 'x-forwarded-for' ? '192.0.2.1, 10.0.0.1' : null) } })).toBe('192.0.2.1');
  });
  it('every admin API goes through it, and answers the same 401 either way', () => {
    for (const f of ['app/api/admin/route.ts', 'app/api/admin/pilot/route.ts', 'app/api/admin/review-requests/route.ts', 'app/api/admin/photos/route.ts']) {
      const code = readFileSync(resolve(__dirname, '..', f), 'utf8');
      expect(code, f).toMatch(/if \(!\(await adminAuthorized\(request, supabaseAdmin\)\)\) \{\s*return NextResponse\.json\(\{ error: 'Unauthorized' \}, \{ status: 401 \}\);/);
      expect(code, f).not.toMatch(/verifyAdminAuth\(/);
    }
  });
});

describe('the launch check on the admin password (release 8)', () => {
  const line = (pw: string) => settingChecks({ ADMIN_PASSWORD: pw } as any).find((c) => c.key === 'ADMIN_PASSWORD')!;
  it('8 characters or more is enough, and says the lockout is what protects it', () => {
    expect(line('12345678')).toMatchObject({ ok: true });
    expect(line('12345678').detail).toMatch(/locked out/);
    expect(line('1234567')).toMatchObject({ ok: false });
    expect(line('')).toMatchObject({ ok: false });
  });
});
