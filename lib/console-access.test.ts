import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(__dirname, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('Tarkett console access: named, revocable, logged, never a shared login', () => {
  const routes = walk(join(ROOT, 'app/api/console')).filter((f) => f.endsWith('route.ts'));
  it('every console route that serves a signed-in person re-reads that person\'s "active" on every request', () => {
    for (const f of routes) {
      const code = readFileSync(f, 'utf8');
      if (/\/(login|logout)\//.test(f)) continue;
      expect(code, f).toMatch(/funder_users'\)\.select\('[^']*active/);
      expect(code, f).toMatch(/!funder\?\.active/);
    }
  });
  it('no console route accepts the admin password or a shared code', () => {
    for (const f of [...routes, ...walk(join(ROOT, 'app/console'))]) {
      const code = readFileSync(f, 'utf8');
      expect(code, f).not.toMatch(/ADMIN_PASSWORD|verifyAdminAuth|ACCESS_CODE|sharedCode/);
    }
  });
  it('sign-ins and page loads are logged', () => {
    expect(readFileSync(join(ROOT, 'app/api/console/verify/route.ts'), 'utf8')).toMatch(/view: 'signed_in'/);
    expect(readFileSync(join(ROOT, 'app/api/console/data/route.ts'), 'utf8')).toMatch(/console_views'\)\.insert/);
  });
  it('an operator can revoke a person at once from /admin/pilot', () => {
    expect(readFileSync(join(ROOT, 'app/api/admin/pilot/route.ts'), 'utf8')).toMatch(/case 'console_user_set'/);
  });
});
