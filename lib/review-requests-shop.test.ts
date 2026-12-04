import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { getTenantBySlug } from './tenant';
import { hashEmail } from './review-requests';
import { handleShopRequest, oneCustomerCsv, OWN_CUSTOMERS_CONFIRMATION } from './review-requests-shop';
import { memoryStore } from './review-requests-test-fixtures';
import type { RequestShop, Composed } from './review-requests-data';

const tenant = getTenantBySlug('stellar');
const SHOP: RequestShop = { id: '11111111-2222-4333-8444-555555555555', tenantId: 't1', name: 'Example Floors', town: 'Exampleton', contactEmail: 'owner@shop.example.com', reviewLink: 'https://search.google.com/local/writereview?placeid=ChIJexample000000000000000' };
const ON = { REVIEW_REQUESTS_SHOPS: 'on', REVIEW_REQUESTS: 'on', LEGAL_REGISTERED_ADDRESS: '1 Made Up Street, Testtown, TT1 1TT', CANCEL_HASH_SECRET: 'test-secret' };
const run = (body: any, env: any = ON, store = memoryStore(), sent: Composed[] = []) =>
  handleShopRequest(body, { shop: SHOP, store, tenant, env, deps: { send: async (e) => { sent.push(e); return true; }, gapMs: 0 }, now: new Date('2026-11-24T12:00:00Z') });
const CSV = 'email,first_name\nsam@example.invalid,Sam\njo@example.invalid,Jo\nsam@example.invalid,Sam\nowner@shop.example.com,\n';

describe('review requests v2: the shop sends its own', () => {
  const was = { s: process.env.CANCEL_HASH_SECRET, a: process.env.LEGAL_REGISTERED_ADDRESS };
  beforeAll(() => { process.env.CANCEL_HASH_SECRET = 'test-secret'; process.env.LEGAL_REGISTERED_ADDRESS = ON.LEGAL_REGISTERED_ADDRESS; });
  afterAll(() => { if (was.s === undefined) delete process.env.CANCEL_HASH_SECRET; else process.env.CANCEL_HASH_SECRET = was.s; if (was.a === undefined) delete process.env.LEGAL_REGISTERED_ADDRESS; else process.env.LEGAL_REGISTERED_ADDRESS = was.a; });
  it('is off by default: 404 for preview and send', async () => {
    expect((await run({ action: 'preview', csv: CSV }, { ...ON, REVIEW_REQUESTS_SHOPS: undefined })).status).toBe(404);
    expect((await run({ action: 'send', csv: CSV, ownCustomers: true, confirmCount: 2 }, {})).status).toBe(404);
  });
  it('a preview sends nothing and writes nothing, shows who and why, and the email', async () => {
    const store = memoryStore(); const sent: Composed[] = [];
    const r = await run({ action: 'preview', csv: CSV }, ON, store, sent);
    expect(r.status).toBe(200);
    expect(r.body.willSend).toBe(2);
    expect(r.body.rows.filter((x: any) => !x.send).map((x: any) => x.reason)).toEqual(['already in this file (row 2)', "the shop's own address"]);
    expect(r.body.sample.subject).toBe('How was your experience with Example Floors?');
    expect(r.body.sample.replyTo).toBe('owner@shop.example.com');
    expect(r.body.confirmation).toBe(OWN_CUSTOMERS_CONFIRMATION);
    expect(sent.length).toBe(0); expect(store.rows.length).toBe(0); expect(store.history.size).toBe(0);
  });
  it('one customer at a time goes through the same checks', async () => {
    expect(oneCustomerCsv('a@example.invalid', 'Sam, "x"')).toBe('email,first_name\na@example.invalid,Sam   x\n');
    const r = await run({ action: 'preview', email: 'sam@example.invalid', firstName: 'Sam' });
    expect(r.body.willSend).toBe(1);
  });
  it('sending needs the tick every time; it is never assumed', async () => {
    const sent: Composed[] = [];
    for (const ownCustomers of [undefined, false, 'true', 1]) {
      const r = await run({ action: 'send', csv: CSV, confirmCount: 2, ownCustomers }, ON, memoryStore(), sent);
      expect(r.status).toBe(400);
    }
    expect(sent.length).toBe(0);
  });
  it('sends with the tick, the switch and the address set; a second send asks nobody twice', async () => {
    const store = memoryStore(); const sent: Composed[] = [];
    const r = await run({ action: 'send', csv: CSV, confirmCount: 2, ownCustomers: true }, ON, store, sent);
    expect(r).toMatchObject({ status: 200, body: { sent: 2 } });
    expect(sent.map((e) => e.to)).toEqual(['sam@example.invalid', 'jo@example.invalid']);
    for (const e of sent) {
      expect(e.replyTo).toBe('owner@shop.example.com');
      expect(e.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(e.text).toMatch(/How was your experience with Example Floors\?/);
      expect(e.html).toContain('Leave a review on Google');
      expect(e.html).toContain(SHOP.reviewLink);
    }
    // Only one-way codes are kept.
    expect(JSON.stringify(store.rows) + JSON.stringify(Array.from(store.history.entries()))).not.toMatch(/@/);
    const again = await run({ action: 'preview', csv: CSV }, ON, store);
    expect(again.body.willSend).toBe(0);
  });
  it('the do-not-email list is checked, and the shop is not told why beyond "cannot be emailed"', async () => {
    const store = memoryStore({ suppressed: [hashEmail('jo@example.invalid')] });
    const r = await run({ action: 'preview', csv: CSV }, ON, store);
    expect(r.body.rows.find((x: any) => x.email === 'jo@example.invalid').reason).toBe('cannot be emailed');
    expect(JSON.stringify(r.body)).not.toMatch(/unsubscribed/);
  });
  it('without the sending switch or the registered address, nothing goes', async () => {
    for (const env of [{ ...ON, REVIEW_REQUESTS: 'off' }, { ...ON, LEGAL_REGISTERED_ADDRESS: '' }]) {
      const sent: Composed[] = [];
      const r = await run({ action: 'send', csv: CSV, confirmCount: 2, ownCustomers: true }, env, memoryStore(), sent);
      expect(r.status).toBe(403); expect(sent.length).toBe(0);
    }
  });
  it('a list that changed since the preview is not sent', async () => {
    const r = await run({ action: 'send', csv: CSV, confirmCount: 3, ownCustomers: true });
    expect(r.status).toBe(409);
  });
});

describe('Tarkett can never see review requests', () => {
  const ROOT = resolve(__dirname, '..');
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const consoleFiles = [
    ...walk(join(ROOT, 'app/console')), ...walk(join(ROOT, 'app/api/console')), join(ROOT, 'app/api/cron/console-summary/route.ts'),
    ...readdirSync(join(ROOT, 'lib')).filter((f) => /^console-.*\.ts$/.test(f) && !f.endsWith('.test.ts')).map((f) => join(ROOT, 'lib', f)),
    join(ROOT, 'lib/network-summary.ts'), join(ROOT, 'lib/league.ts'),
  ].filter((f) => /\.(ts|tsx)$/.test(f));
  it('no console file reads or names a review-request table or module that holds addresses, codes or lists', () => {
    expect(consoleFiles.length).toBeGreaterThan(8);
    for (const f of consoleFiles) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      // Allowed since 4 Dec (Liam): network totals from the counts-only send record, through lib/review-request-credit.ts.
      expect(code, f).not.toMatch(/review_requests\b|review_request_history|review_request_suppressions|review-requests(-[a-z]+)?['"]|\/review-requests\//);
      for (const m of Array.from(code.matchAll(/from\('review_request_sends'\)\.select\('([^']*)'\)/g))) expect(m[1], f).toBe('retailer_id');
    }
  });
  it('the counts-only module never touches an address, a code or a customer', () => {
    const credit = readFileSync(join(ROOT, 'lib/review-request-credit.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(credit).not.toMatch(/email_|\.email\b|emailHash|hash|first_?name|review_requests\b|review_request_history|suppress/i);
    expect(credit).toMatch(/from\('review_request_sends'\)\.select\('batch_id, retailer_id, sent_at, asked, clicks'\)/);
  });
});
