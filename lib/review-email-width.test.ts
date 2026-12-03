import { describe, it, expect } from 'vitest';
import { requestHtml, requestText } from './review-requests';
import { getTenantBySlug } from './tenant';

const p = { shopName: 'Example Floors', town: 'Kettleford', firstName: 'Sam', reviewLink: 'https://search.google.com/local/writereview?placeid=EXAMPLE', unsubscribeUrl: `https://app.stellarlocal.co.uk/api/review-requests/unsubscribe?t=${'a'.repeat(64)}.${'b'.repeat(32)}`, tenant: getTenantBySlug('stellar') };

describe('the review request email fits a phone', () => {
  it('the unsubscribe link is a short link, never the address printed in full', () => {
    const h = requestHtml(p);
    expect(h).toContain(`<a href="${p.unsubscribeUrl}" style="color:#333333;">Stop review requests</a> from every shop that uses Stellar Local.`);
    expect(h).not.toContain(`>${p.unsubscribeUrl}<`);
  });
  it('no word in the visible text is long enough to push the email wider than a phone', () => {
    const visible = requestHtml(p).replace(/<[^>]+>/g, ' ');
    expect(Math.max(...visible.split(/\s+/).map((w) => w.length))).toBeLessThanOrEqual(40);
  });
  it('the plain-text part still carries the full address', () => {
    expect(requestText(p)).toContain(`To stop review requests from every shop that uses Stellar Local:\n${p.unsubscribeUrl}`);
  });
});
