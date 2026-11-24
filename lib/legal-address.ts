/**
 * The provider's registered address, for the footer of emails sent on a shop's
 * behalf (review requests). Not in the code: set LEGAL_REGISTERED_ADDRESS (one line).
 * While it is unset, review requests are not sent (lib/review-requests-admin.ts).
 */
export function registeredAddress(env: Record<string, string | undefined> = process.env): string | null {
  const v = (env.LEGAL_REGISTERED_ADDRESS || '').replace(/\s*[\r\n]+\s*/g, ', ').replace(/(,\s*)+/g, ', ').replace(/\s+/g, ' ').replace(/^[,\s]+|[,\s]+$/g, '');
  return v.length >= 8 ? v.slice(0, 200) : null;
}
