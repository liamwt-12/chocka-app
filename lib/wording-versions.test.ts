import { describe, it, expect } from 'vitest';
import { LEGAL_VERSION } from './stellar-legal';
import { HANDS_OFF_WORDING_VERSION, ACCEPTED_WORDING_VERSIONS, isHandsOff } from './automation-mode';
import { ACCEPTED_TERMS_VERSIONS, hasAcceptedTerms } from './terms-acceptance';

describe('the wording versions (dated 3 December 2026)', () => {
  it('the terms and the hands-off wording are both version 2026-12-03, and only that is accepted', () => {
    expect(LEGAL_VERSION).toBe('2026-12-03');
    expect(HANDS_OFF_WORDING_VERSION).toBe('2026-12-03');
    expect(ACCEPTED_TERMS_VERSIONS).toEqual(['2026-12-03']);
    expect(ACCEPTED_WORDING_VERSIONS).toEqual(['2026-12-03']);
  });
  it('the old draft no longer counts (nobody accepted it, on staging or production)', () => {
    expect(hasAcceptedTerms({ terms_accepted_at: '2026-11-30T10:00:00Z', terms_version: '2026-11-24-draft' })).toBe(false);
    expect(isHandsOff({ automation_mode: 'hands_off', automation_consent_at: '2026-11-30T10:00:00Z', automation_consent_version: '2026-11-24-draft' } as any, { HANDS_OFF_MODE: 'on' } as any)).toBe(false);
  });
});
