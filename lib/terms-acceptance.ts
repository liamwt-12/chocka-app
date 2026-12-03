/**
 * The terms tick at onboarding (Stellar). OFF unless TERMS_ACCEPTANCE=on.
 *
 * When on, a Stellar shop must tick "I accept the terms" before it chooses how we
 * work or makes any change to its listing. The tick is recorded with the time and
 * the version of the wording on the screen (users.terms_accepted_at,
 * users.terms_version). A version that is no longer accepted asks again.
 * Chocka is never asked.
 */
import { LEGAL_VERSION } from './stellar-legal';

export const ACCEPTED_TERMS_VERSIONS: readonly string[] = [LEGAL_VERSION];

export function termsAcceptanceRequired(env: Record<string, string | undefined> = process.env): boolean {
  return (env.TERMS_ACCEPTANCE || '').trim().toLowerCase() === 'on';
}

export function hasAcceptedTerms(row: { terms_accepted_at?: string | null; terms_version?: string | null } | null | undefined): boolean {
  return !!row?.terms_accepted_at && !!row.terms_version && ACCEPTED_TERMS_VERSIONS.includes(row.terms_version);
}

/** Does this request have to stop for the terms? Pure: the caller loads the row. */
export function termsBlock(row: { terms_accepted_at?: string | null; terms_version?: string | null; tenants?: { slug?: string | null } | null } | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (!termsAcceptanceRequired(env)) return false;
  if (row?.tenants?.slug !== 'stellar') return false;
  return !hasAcceptedTerms(row);
}

/** The values to store when the shop ticks, or an error if the version is not the current one. */
export function acceptTerms(version: unknown, now: Date = new Date()): { ok: true; update: { terms_accepted_at: string; terms_version: string } } | { ok: false; error: string } {
  if (version !== LEGAL_VERSION) return { ok: false, error: 'The terms have changed since this page was opened. Please reload and read them again.' };
  return { ok: true, update: { terms_accepted_at: now.toISOString(), terms_version: LEGAL_VERSION } };
}

export const TERMS_REQUIRED_RESPONSE = { error: 'Please accept the terms first.', code: 'terms_required' } as const;
