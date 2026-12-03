import { describe, it, expect } from 'vitest';
import { termsAcceptanceRequired, hasAcceptedTerms, termsBlock, acceptTerms } from './terms-acceptance';
import { LEGAL_VERSION, TERMS_ACCEPTANCE, STELLAR_TERMS, STELLAR_PRIVACY, TARKETT_RECEIVES, TARKETT_NEVER } from './stellar-legal';

const ON = { TERMS_ACCEPTANCE: 'on' };
const stellar = (x: object = {}) => ({ tenants: { slug: 'stellar' }, ...x });

describe('the terms tick', () => {
  it('is off unless TERMS_ACCEPTANCE=on, and never asked of Chocka', () => {
    expect(termsAcceptanceRequired({})).toBe(false);
    expect(termsBlock(stellar(), {})).toBe(false);
    expect(termsBlock({ tenants: { slug: 'chocka' } }, ON)).toBe(false);
  });
  it('blocks a Stellar shop until it has ticked the current version', () => {
    expect(termsBlock(stellar(), ON)).toBe(true);
    expect(termsBlock(stellar({ terms_accepted_at: '2026-11-24T10:00:00Z', terms_version: 'an-old-draft' }), ON)).toBe(true);
    expect(termsBlock(stellar({ terms_accepted_at: '2026-11-24T10:00:00Z', terms_version: LEGAL_VERSION }), ON)).toBe(false);
    expect(hasAcceptedTerms({ terms_version: LEGAL_VERSION })).toBe(false); // no time, no acceptance
  });
  it('records the time and the version, and refuses a stale page', () => {
    const now = new Date('2026-11-24T10:00:00Z');
    expect(acceptTerms(LEGAL_VERSION, now)).toEqual({ ok: true, update: { terms_accepted_at: now.toISOString(), terms_version: LEGAL_VERSION } });
    expect(acceptTerms('something-else').ok).toBe(false);
    expect(acceptTerms(undefined).ok).toBe(false);
  });
});

describe('the Stellar terms and privacy wording', () => {
  const all = [STELLAR_TERMS, STELLAR_PRIVACY].flatMap((d) => [d.title, d.intro, ...d.sections.flatMap((s) => [s.heading, ...(s.paragraphs || []), ...(s.list || []), ...(s.after || [])])]).concat(Object.values(TERMS_ACCEPTANCE)).join('\n');
  it('never says free, never uses a dash, and never says how long it lasts', () => {
    expect(all).not.toMatch(/\bfree\b|—|–/i);
    expect(all).not.toMatch(/\bpilot\b|\btrial\b|temporar|permanent|until (the end of|\w+ 20\d\d)|service (ends|lasts)|for as long as tarkett/i);
  });
  it('names the provider, says no charge without agreement, and says what Tarkett receives and never receives', () => {
    expect(all).toMatch(/Useful for Humans Ltd/);
    expect(all).toMatch(/Tarkett currently covers the cost/);
    expect(all).toMatch(/never charge your shop for anything unless you have agreed to it first/);
    for (const x of [...TARKETT_RECEIVES, ...TARKETT_NEVER]) expect(all).toContain(x);
  });
  it('carries the review request rules and the erasure exception', () => {
    expect(all).toMatch(/30 days/);
    expect(all).toMatch(/12 months/);
    expect(all).toMatch(/one-way code/);
    expect(all).toMatch(/keep only the one-way code/);
  });
});
