import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('Stellar wording tweaks (3 December)', () => {
  it('an expired invite says "you will be sent a fresh link" on Stellar; Chocka keeps its words', () => {
    const s = src('app/invite/[token]/page.tsx');
    expect(s).toContain("'Invites are valid for 30 days. Reply to the email that brought you here, and you will be sent a fresh link.'");
    expect(s).toContain('`Invites are valid for 30 days. Reply to the email that brought you here and we will send a fresh link.`');
  });
  it('signed out of onboarding, a Stellar shop is asked plainly to sign in again, with one button', () => {
    const s = src('app/onboarding/page.tsx');
    expect(s).toMatch(/if \(isNotAuth\) return <StellarAuditError heading=\{'Please sign in again'\}[^\n]*actions=\{\[\{ label: 'Sign in with Google', onClick: toGoogle \}\]\} \/>;/);
    expect(s).not.toMatch(/isDisconnected \|\| isNotAuth\) \? \[\{ label: 'Sign in with a different account'/);
  });
});
