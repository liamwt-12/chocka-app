import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { settingChecks, schemaChecks, dataChecks, summary, SCHEMA_PROBES, FUNCTION_PROBES, NOT_PROBEABLE } from './readiness';

const FULL = { BILLING_TERM_START: '2030-01-01', BILLING_TERM_END: '2030-12-31', SESSION_SECRET: 's'.repeat(32), SECRET_ENCRYPTION_KEY: 'k', CANCEL_HASH_SECRET: 'c', CRON_SECRET: 'x', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec', ANTHROPIC_API_KEY: 'a', STELLAR_APP_URL: 'https://app.example', ADMIN_PASSWORD: 'p'.repeat(24), RESEND_API_KEY: 'r', SESSION_ACCEPT_LEGACY_COOKIE: 'false', CRON_ACCEPT_QUERY_SECRET: 'false' };

describe('settings', () => {
  it('everything set: nothing to fix', () => {
    expect(summary(settingChecks(FULL))).toEqual({ ready: true, toFix: 0 });
  });
  it('each missing setting is named, with what breaks without it', () => {
    const checks = settingChecks({});
    const missing = checks.filter((c) => c.ok === false).map((c) => c.key);
    expect(missing).toEqual(expect.arrayContaining(['SESSION_SECRET', 'SECRET_ENCRYPTION_KEY', 'CANCEL_HASH_SECRET', 'CRON_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ANTHROPIC_API_KEY', 'STELLAR_APP_URL', 'ADMIN_PASSWORD', 'SESSION_ACCEPT_LEGACY_COOKIE']));
    expect(checks.find((c) => c.key === 'CRON_SECRET')!.detail).toMatch(/no post, reply, figure or daily check runs/);
  });
  it('NEVER reveals a value, only whether it is there', () => {
    const secretish = { ...FULL, SESSION_SECRET: 'TOPSECRET-session-value-123456789', ADMIN_PASSWORD: 'hunter2-hunter2-hunter2', CRON_SECRET: 'cron-value-xyz', GOOGLE_CLIENT_SECRET: 'google-secret-abc', BILLING_PRICE_PENCE_PER_SHOP: '4242', BILLING_MONTHLY_CAP_PENCE: '77777' };
    const text = JSON.stringify(settingChecks(secretish));
    for (const v of ['TOPSECRET', 'hunter2', 'cron-value', 'google-secret', '4242', '77777']) expect(text).not.toContain(v);
    expect(text).toMatch(/Price per shop set; monthly cap set/);
  });
  it('a short admin password is called out; the old cookie still being accepted is a thing to fix', () => {
    expect(settingChecks({ ...FULL, ADMIN_PASSWORD: 'short' }).find((c) => c.key === 'ADMIN_PASSWORD')).toMatchObject({ ok: false });
    expect(settingChecks({ ...FULL, SESSION_ACCEPT_LEGACY_COOKIE: undefined }).find((c) => c.key === 'SESSION_ACCEPT_LEGACY_COOKIE')).toMatchObject({ ok: false });
  });
  it('switches are shown for information, so nothing is on by surprise', () => {
    const on = settingChecks({ ...FULL, WELCOME_EMAIL: 'on', SHOP_PHOTOS: 'on', TARKETT_CONSOLE_ENABLED: 'on', LIVE_REQUIRES: 'access' });
    expect(on.find((c) => c.key === 'WELCOME_EMAIL')).toMatchObject({ ok: null, detail: expect.stringMatching(/^ON/) });
    expect(on.find((c) => c.key === 'TARKETT_CONSOLE_ENABLED')!.detail).toMatch(/privacy checklist/);
    // Relaxing what counts as live changes what is billed: a cross, not a note.
    expect(on.find((c) => c.key === 'LIVE_REQUIRES')).toMatchObject({ ok: false, detail: expect.stringMatching(/RELAXED: .*without matched, verified/) });
    expect(summary(on).ready).toBe(false);
    expect(summary(settingChecks({ ...FULL, WELCOME_EMAIL: 'on' })).ready).toBe(true);
    // The full definition, spelt out, is fine; a typo is ignored and flagged.
    expect(settingChecks({ ...FULL, LIVE_REQUIRES: 'matched,verified,access' }).find((c) => c.key === 'LIVE_REQUIRES')!.ok).toBeNull();
    expect(settingChecks({ ...FULL, LIVE_REQUIRES: 'matched;verified' }).find((c) => c.key === 'LIVE_REQUIRES')).toMatchObject({ ok: false, detail: expect.stringMatching(/has been ignored/) });
    // No term set means no statement can be produced: a cross, cap or no cap.
    expect(settingChecks({ ...FULL, BILLING_TERM_START: '', BILLING_TERM_END: '' }).find((c) => c.key === 'BILLING')).toMatchObject({ ok: false, detail: expect.stringMatching(/No statement can be produced until the term is set/) });
    expect(settingChecks({ ...FULL, BILLING_TERM_START: '2030-01-01', BILLING_TERM_END: '' }).find((c) => c.key === 'BILLING')!.ok).toBe(false);
    expect(settingChecks({ ...FULL, BILLING_MONTHLY_CAP_PENCE: '2500', BILLING_TERM_START: '2030-01-01', BILLING_TERM_END: '2030-12-31' }).find((c) => c.key === 'BILLING')!.ok).toBeNull();
    expect(settingChecks(FULL).find((c) => c.key === 'WELCOME_EMAIL')!.detail).toMatch(/^Off/);
  });
  it('the total ceiling: present or absent, never its value; wrong, or without the term, a cross', () => {
    const line = (env: any) => settingChecks(env).find((c) => c.key === 'BILLING_TOTAL_CEILING')!;
    expect(line(FULL)).toMatchObject({ ok: null, detail: expect.stringMatching(/^Not set\./) });
    expect(summary(settingChecks(FULL)).ready).toBe(true);
    const set = line({ ...FULL, BILLING_PRICE_PENCE_PER_SHOP: '777', BILLING_TOTAL_CEILING_PENCE: '12345' });
    expect(set).toMatchObject({ ok: null, detail: expect.stringMatching(/^Set\. Fees across the term, after the monthly cap, stop at it/) });
    expect(JSON.stringify(settingChecks({ ...FULL, BILLING_TOTAL_CEILING_PENCE: '12345' }))).not.toContain('12345');
    expect(line({ ...FULL, BILLING_TOTAL_CEILING_PENCE: '12345' }).detail).toMatch(/No price is set/);
    for (const bad of ['12.5', '0', 'abc']) {
      expect(line({ ...FULL, BILLING_TOTAL_CEILING_PENCE: bad })).toMatchObject({ ok: false, detail: expect.stringMatching(/not a whole number of pence/) });
      expect(JSON.stringify(settingChecks({ ...FULL, BILLING_TOTAL_CEILING_PENCE: bad }))).not.toContain(`"${bad}"`);
      expect(settingChecks({ ...FULL, BILLING_TOTAL_CEILING_PENCE: bad }).find((c) => c.key === 'BILLING')!.ok).toBe(false);
    }
    const noTerm = { ...FULL, BILLING_TERM_START: '', BILLING_TERM_END: '', BILLING_TOTAL_CEILING_PENCE: '12345' };
    expect(line(noTerm)).toMatchObject({ ok: false, detail: expect.stringMatching(/the term it belongs to is not/) });
    expect(settingChecks(noTerm).find((c) => c.key === 'BILLING')!.detail).toMatch(/a total ceiling is set \(BILLING_TOTAL_CEILING_PENCE\) but the term it belongs to is not/);
  });
});

describe('review requests', () => {
  it('the launch check shows the switch, Off unless REVIEW_REQUESTS=on', () => {
    expect(settingChecks(FULL).find((c) => c.key === 'REVIEW_REQUESTS')).toMatchObject({ ok: null, detail: expect.stringMatching(/^Off\. .*nothing can be sent/) });
    expect(settingChecks({ ...FULL, REVIEW_REQUESTS: 'on' }).find((c) => c.key === 'REVIEW_REQUESTS')!.detail).toMatch(/^ON\./);
  });
  it('its tables missing are a note while it is off, and something to fix once it is on', async () => {
    const db = { from: (t: string) => ({ select: () => ({ limit: async () => ({ error: t.startsWith('review_request') ? { message: 'relation does not exist' } : null }) }) }) };
    const off = (await schemaChecks(db, {})).filter((c) => c.key.startsWith('review_request') && !c.key.startsWith('review_request_sends'));
    expect(off).toHaveLength(3);
    expect(off.every((c) => c.ok === null && /Needed only before REVIEW_REQUESTS=on: apply migration 20261121100000_review_requests/.test(c.detail))).toBe(true);
    const on = (await schemaChecks(db, { REVIEW_REQUESTS: 'on' })).filter((c) => c.key.startsWith('review_request') && !c.key.startsWith('review_request_sends'));
    expect(on.every((c) => c.ok === false)).toBe(true);
  });
});

describe('database', () => {
  it('a missing column names the migration to apply', async () => {
    const db = { rpc: async () => ({ error: null }), from: (t: string) => ({ select: (cols: string) => ({ limit: async () => ({ error: t === 'live_months' || cols.includes('welcome_email_sent_at') ? { message: 'column does not exist' } : null }) }) }) };
    const checks = await schemaChecks(db);
    const bad = checks.filter((c) => c.ok === false);
    expect(bad.map((c) => c.detail)).toEqual(['Not in the database. Apply migration 20261117100000_welcome_email_marker.', 'Not in the database. Apply migration 20261117110000_ad_spend_and_live_months.']);
  });
  it('a missing function names the migration to apply, and asking about it asks nothing of the figures', async () => {
    const asked: any[] = [], from = () => ({ select: () => ({ limit: async () => ({ error: null }) }) });
    const look = async (error: any) => (await schemaChecks({ from, rpc: async (...a: any[]) => { asked.push(a); return { error }; } })).find((c) => c.key === 'function:metric_period_sums');
    expect(await look(null)).toMatchObject({ ok: true }); expect(await look({ message: 'no function' })).toMatchObject({ ok: false, detail: 'Not in the database. Apply migration 20261224100000_metric_period_sums.' });
    expect(asked[0]).toEqual(['metric_period_sums', { p_periods: [] }]);
  });
  it('every migration this work adds is probed, and every probe names a migration that exists', () => {
    const files = readdirSync(new URL('../supabase/migrations', import.meta.url)).map((f) => f.replace(/\.sql$/, ''));
    for (const p of SCHEMA_PROBES) expect(files).toContain(p.migration);
    // Each is either probed, or named as one that cannot be (a rule, not a column) and listed for a person to confirm.
    for (const mine of files.filter((f) => f >= '20261117')) expect(SCHEMA_PROBES.some((p) => p.migration === mine) || FUNCTION_PROBES.some((p) => p.migration === mine) || NOT_PROBEABLE.some((p) => p.migration === mine), mine).toBe(true);
    for (const p of NOT_PROBEABLE) expect(files).toContain(p.migration);
  });
  it('the columns probed are really in the migration named', () => {
    for (const p of SCHEMA_PROBES.filter((x) => x.migration >= '20261117')) {
      const sql = readFileSync(new URL(`../supabase/migrations/${p.migration}.sql`, import.meta.url), 'utf8');
      for (const col of p.columns.split(',').map((c) => c.trim())) expect(sql).toContain(col);
    }
  });
});

describe('shops and jobs', () => {
  const NOW = new Date('2026-11-20T12:00:00Z');
  const db = (shops: any[], lastSync: string | null) => ({ from: (t: string) => {
    const q: any = { select: () => q, eq: () => q, not: () => q, order: () => q, limit: async () => ({ data: lastSync ? [{ metrics_synced_at: lastSync }] : [] }), then: (res: any) => res({ data: shops, error: null }) };
    return q;
  } });
  it('counts shops, and says how many have no expected listing', async () => {
    const c = await dataChecks(db([{ id: 1, place_id: 'x', user_id: 'u' }, { id: 2, place_id: null, user_id: null }, { id: 3, place_id: null, user_id: null, delisted_at: '2026-01-01' }], '2026-11-20T11:00:00Z'), 't', NOW);
    expect(c.find((x) => x.key === 'shops')!.detail).toBe('2 shops, 1 connected.');
    expect(c.find((x) => x.key === 'place_ids')!.detail).toMatch(/^1 shop has no expected listing/);
    expect(c.find((x) => x.key === 'jobs')).toMatchObject({ ok: true });
  });
  it('jobs that have stopped are a thing to fix; with no shop connected there is nothing to judge', async () => {
    expect((await dataChecks(db([{ id: 1, place_id: 'x', user_id: 'u' }], '2026-11-15T11:00:00Z'), 't', NOW)).find((x) => x.key === 'jobs')).toMatchObject({ ok: false });
    expect((await dataChecks(db([{ id: 1, place_id: 'x', user_id: 'u' }], null), 't', NOW)).find((x) => x.key === 'jobs')).toMatchObject({ ok: false });
    expect((await dataChecks(db([{ id: 1, place_id: 'x', user_id: null }], null), 't', NOW)).find((x) => x.key === 'jobs')).toMatchObject({ ok: null });
  });
});
