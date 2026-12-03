import { describe, it, expect } from 'vitest';
import { getTenantBySlug } from './tenant';

describe('Stellar has one address for shops to write to', () => {
  it('hello@stellarlocal.co.uk everywhere a shop is told to write (sign-in, onboarding errors, help)', () => {
    const t = getTenantBySlug('stellar');
    expect(t.supportEmail).toBe('hello@stellarlocal.co.uk');
    expect(t.teamEmail).toBe('hello@stellarlocal.co.uk');
  });
  it('Chocka keeps its own', () => {
    expect(getTenantBySlug('chocka').teamEmail).toBe('team@chocka.co.uk');
  });
});
