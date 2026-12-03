import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { welcomeEmail } from './welcome';
import { consoleLoginEmail } from './console-login-email';
import { consoleSummaryEmail } from './console-summary';
import { getTenantBySlug } from './tenant';

const stellar = getTenantBySlug('stellar');
const chocka = getTenantBySlug('chocka');
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const sizes = (html: string) => Array.from(html.matchAll(/font-size:\s*(\d+)px/g)).map((m) => Number(m[1]));

describe('the Stellar welcome email', () => {
  const m = welcomeEmail({ shopName: 'Example Floors', tenant: stellar });
  it('is in the Stellar frame: the logo, Lato, black and white, nothing under 16px, no pale grey', () => {
    expect(m.html).toContain('/brand/stellar/logo-email.png');
    expect(m.html).toContain("'Lato'");
    expect(m.html).not.toMatch(/#999|#eee|border-radius|Courier/i);
    // 22px is the logo's alt-text size, shown only if images are blocked.
    expect(Math.min(...sizes(m.html))).toBeGreaterThanOrEqual(16);
    expect(m.html + m.text).not.toMatch(/[—–]|\bfree\b/i);
  });
  it('says the same things, with a plain-text part', () => {
    for (const s of ['Thank you. That was the only thing we needed from you.', 'Nothing has been changed on your Google listing.', 'You stay in charge.']) {
      expect(m.html).toContain(s); expect(m.text).toContain(s);
    }
    expect(m.subject).toBe('Example Floors is connected to Stellar Local');
  });
  it('Chocka\'s welcome email is unchanged (its own frame, no text part)', () => {
    const c = welcomeEmail({ shopName: 'Example Plumbing', tenant: chocka });
    expect(c.text).toBeUndefined();
    expect(c.html).toContain("font-family:'Courier New',monospace;");
    expect(c.html).toContain('Open my dashboard');
  });
});

describe('the console sign-in email', () => {
  const m = consoleLoginEmail({ link: 'https://app.example/api/console/verify?token=abc', minutes: 15, tenant: stellar });
  it('is in the Stellar frame with a plain-text part, and carries the link', () => {
    expect(m.subject).toBe('Your Stellar Local console sign-in link');
    expect(m.html).toContain('/brand/stellar/logo-email.png');
    expect(m.html).toContain('href="https://app.example/api/console/verify?token=abc"');
    expect(m.text).toContain('https://app.example/api/console/verify?token=abc');
    expect(m.text).toContain('It works once, for 15 minutes.');
    expect(Math.min(...sizes(m.html))).toBeGreaterThanOrEqual(16);
  });
  it('the route sends it, with the text part', () => {
    expect(src('app/api/console/login/route.ts')).toMatch(/consoleLoginEmail\([\s\S]*text: mail\.text/);
  });
});

describe('the monthly summary to Tarkett counts shops properly', () => {
  it('one shop is "1 shop", never "1 shops"', () => {
    const d: any = {
      summary: { monthLabel: 'November 2026', shops: { total: 5, live: 1, liveQuiet: 0, connectedNotLive: 0, invited: 0, notInvited: 4 }, totals: { lines: [], shopsCounted: 1, shopsCompared: 0, note: '', basis: 'last_year', beforeLabel: 'November 2025' }, improvement: { rising: 0, steady: 0, falling: 0, tooEarly: 1, medianActionsChange: null }, reviews: { rating: 4.5, totalReviews: 12, ratedShops: 1, shareAnswered: 0, answeredShops: 1 } },
      trend: [], needsCall: [], campaigns: null,
    };
    const m = consoleSummaryEmail(d, { consoleUrl: 'https://app.example/console/summary', logoUrl: 'https://app.example/logo.png' });
    expect(m.text).toContain('1 shop live,');
    expect(m.text).toContain('across 1 shop.');
    expect(m.text + m.html).not.toMatch(/\b1 shops\b/);
  });
});

describe('Chocka\'s referral page does not exist on the Stellar host', () => {
  it('the referral route\'s layout answers 404 for Stellar and renders the page for anyone else', () => {
    const s = src('app/ref/[code]/layout.tsx');
    expect(s).toMatch(/getRequestTenant\(\)\.slug === 'stellar'\) notFound\(\)/);
    expect(s).toMatch(/return <>\{children\}<\/>/);
  });
});
