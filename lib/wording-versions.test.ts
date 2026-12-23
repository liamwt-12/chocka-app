import { describe, it, expect } from 'vitest';
import { LEGAL_VERSION } from './stellar-legal';
import { HANDS_OFF_WORDING_VERSION, ACCEPTED_WORDING_VERSIONS, isHandsOff } from './automation-mode';
import { ACCEPTED_TERMS_VERSIONS, hasAcceptedTerms } from './terms-acceptance';

describe('the wording versions (terms dated 23 December 2026, hands-off 3 December 2026)', () => {
  it('the terms are version 2026-12-23 and the hands-off wording 2026-12-03, and only those are accepted', () => {
    expect(LEGAL_VERSION).toBe('2026-12-23');
    expect(HANDS_OFF_WORDING_VERSION).toBe('2026-12-03');
    expect(ACCEPTED_TERMS_VERSIONS).toEqual(['2026-12-23']);
    expect(ACCEPTED_WORDING_VERSIONS).toEqual(['2026-12-03']);
  });
  it('the old versions no longer count (nobody accepted them, on staging or production)', () => {
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-12-23T12:00:00Z', terms_version: '2026-12-23' })).toBe(false);
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-12-22T10:00:00Z', terms_version: '2026-12-22' })).toBe(false);
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-12-05T10:00:00Z', terms_version: '2026-12-04' })).toBe(false);
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-12-03T10:00:00Z', terms_version: '2026-12-03' })).toBe(false);
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-11-30T10:00:00Z', terms_version: '2026-11-24-draft' })).toBe(false);
    expect(isHandsOff({ automation_mode: 'hands_off', automation_consent_at: '2026-11-30T10:00:00Z', automation_consent_version: '2026-11-24-draft' } as any, { HANDS_OFF_MODE: 'on' } as any)).toBe(false);
  });
});
