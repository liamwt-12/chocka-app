import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HELP, HELP_REASONS, STELLAR_HELP, helpFor, maskEmail, helpAccountValue, readHelpAccount } from './connect-help';

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const all = (h: { title: string; what: string; next: string[] }) => [h.title, h.what, ...h.next].join(' ');

describe('connect help on Stellar: plain words, and where the listing lives', () => {
  it('covers every reason, with no dashes, no blame words and nothing breezy', () => {
    for (const r of HELP_REASONS) {
      expect(STELLAR_HELP[r], r).toBeTruthy();
      expect(all(STELLAR_HELP[r])).not.toMatch(/[—–]|\bfree\b|you failed|your fault|oops|whoops/i);
    }
  });
  it('whenever the account is the problem, it says business.google.com and the owning or managing account', () => {
    for (const r of ['no_listing', 'wrong_account'] as const) expect(all(STELLAR_HELP[r])).toContain('business.google.com');
    expect(all(STELLAR_HELP.no_listing)).toMatch(/owns or manages it/);
  });
  it('Chocka keeps its own words', () => {
    for (const r of HELP_REASONS) expect(helpFor(r, 'chocka')).toBe(HELP[r]);
    expect(helpFor('no_listing', 'stellar')).toBe(STELLAR_HELP.no_listing);
  });
});

describe('which Google account was used', () => {
  it('is masked: the first letter and the domain only', () => {
    expect(maskEmail('jo.bloggs@gmail.com')).toBe('j…@gmail.com');
    expect(maskEmail('a@example.co.uk')).toBe('a…@example.co.uk');
    expect(maskEmail('not an email')).toBeNull(); expect(maskEmail(null)).toBeNull();
  });
  it('is signed: a changed or foreign cookie is ignored', () => {
    const v = helpAccountValue('jo.bloggs@gmail.com', 'k'.repeat(40))!;
    expect(readHelpAccount(v, 'k'.repeat(40))).toBe('j…@gmail.com');
    expect(readHelpAccount(v, 'x'.repeat(40))).toBeNull();
    const [, sig] = v.split('.');
    expect(readHelpAccount(`${Buffer.from('evil text').toString('base64url')}.${sig}`, 'k'.repeat(40))).toBeNull();
    expect(readHelpAccount(undefined, 'k'.repeat(40))).toBeNull();
  });
  it('is only set by sign-in on Stellar\'s no-listing redirects, httpOnly, ten minutes, never in the address', () => {
    const cb = src('app/api/auth/callback/google/route.ts');
    expect(cb.match(/withHelpAccount\(NextResponse\.redirect/g)!.length).toBe(3);
    expect(cb).toMatch(/if \(tenantSlug !== 'stellar' \|\| !\(dest\.startsWith\('\/connect-help\?why=no_listing'\) \|\| dest === '\/no-profile'\)\) return response;/);
    expect(cb).toMatch(/httpOnly: true, sameSite: 'lax'/);
    expect(cb).not.toMatch(/helpPath\([^)]*email/);
  });
  it('is shown only on Stellar\'s pages; other brands get the pages as before', () => {
    const page = src('app/no-profile/page.tsx');
    expect(page).toMatch(/if \(tenant\.slug !== 'stellar'\) return <NoProfileClient \/>;/);
    expect(src('app/connect-help/page.tsx')).toMatch(/why === 'no_listing' \|\| why === 'wrong_account' \? readHelpAccount/);
  });
});

describe('business.google.com is a link on the Stellar help pages', () => {
  it('splits a line around it, and leaves other lines alone', async () => {
    const { splitForLink } = await import('./connect-help');
    expect(splitForLink('Open business.google.com and see.')).toEqual([{ text: 'Open ' }, { text: 'business.google.com', link: 'https://business.google.com' }, { text: ' and see.' }]);
    expect(splitForLink('No link here.')).toEqual([{ text: 'No link here.' }]);
  });
  it('the unknown page does not repeat "open the link in your invitation"', () => {
    expect(src('app/connect-help/page.tsx')).toMatch(/retry \|\| why === 'unknown' \? \[\]/);
  });
});
