import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { requestHtml, requestText } from './review-requests';
import { prepareLogo, logoPath, logoUrl, LOGO_MAX_BYTES } from './shop-logo';
import { getTenantBySlug } from './tenant';
import { makePng, makeJpeg, contains, GPS_MARKER } from './image-test-fixtures';

const REVIEW = 'https://search.google.com/local/writereview?placeid=EXAMPLE';
const base = { shopName: 'Example Floors', town: 'Kettleford', firstName: 'Sam', reviewLink: REVIEW, unsubscribeUrl: 'https://app.stellarlocal.co.uk/api/review-requests/unsubscribe?t=abc', tenant: getTenantBySlug('stellar') };
const hrefs = (h: string) => Array.from(h.matchAll(/<a [^>]*href="([^"]+)"/g)).map((m) => m[1].replace(/&amp;/g, '&'));
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#9733;/g, '★');
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('the review request email: five stars, no gating', () => {
  const h = requestHtml(base);
  it('five stars and the button, every one going to the same Google review page', () => {
    const links = hrefs(h);
    expect(links.filter((l) => l === REVIEW)).toHaveLength(6);           // five stars and the button
    expect(new Set(links)).toEqual(new Set([REVIEW, base.unsubscribeUrl]));  // nothing else to click
    expect((h.match(/&#9733;<\/a>/g) || []).length).toBe(5);
  });
  it('never asks for a rating, routes by rating, or sounds like review gating', () => {
    expect(text(h)).not.toMatch(/\brate\b|rating|how many stars|choose a star|tap a star|pick a star|if you (were|are) happy|not happy|unhappy|bad experience|tell us first|private feedback/i);
    expect(text(h)).toContain('an honest review on Google, whatever your experience was');
  });
  it('no dash, and nothing wider than a phone', () => {
    expect(text(h)).not.toMatch(/[—–]/);
    expect(Math.max(...text(h).split(/\s+/).map((w) => w.length))).toBeLessThanOrEqual(40);
  });
  it('the shop\'s logo at the top when it has one; its name when it has none (nothing breaks)', () => {
    const withLogo = requestHtml({ ...base, logoUrl: 'https://app.stellarlocal.co.uk/api/shop-logo/r1?v=1' });
    expect(withLogo).toMatch(/<img src="https:\/\/app\.stellarlocal\.co\.uk\/api\/shop-logo\/r1\?v=1" alt="Example Floors"/);
    expect(h).not.toContain('<img');
    expect(h).toMatch(/font-size:28px[^>]*>Example Floors<\/p>/);
    expect(requestHtml({ ...base, logoUrl: null })).toBe(h);
  });
  it('the plain-text part is unchanged: the review link and the full unsubscribe address', () => {
    const t = requestText(base);
    expect(t).toContain(`To leave a review:\n${REVIEW}`);
    expect(t).toContain(base.unsubscribeUrl);
    expect(t).not.toContain('★');
  });
});

describe('the shop\'s logo', () => {
  it('accepts a PNG or JPEG, cleaned of every hidden detail', () => {
    const png = prepareLogo(makePng({ width: 400, height: 120, exif: true, text: true, minBytes: 2000 }));
    expect(png.ok).toBe(true);
    const raw = makeJpeg({ width: 300, height: 100, orientation: 1, minBytes: 2000 });
    expect(contains(raw, GPS_MARKER)).toBe(true);
    const jpg = prepareLogo(raw);
    expect(jpg.ok).toBe(true);
    if (jpg.ok) expect(contains(jpg.image.bytes, GPS_MARKER)).toBe(false);
  });
  it('refuses what is not an image, too small, too large, or too heavy', () => {
    expect(prepareLogo(new TextEncoder().encode('<svg>'.repeat(100))).ok).toBe(false);
    expect(prepareLogo(makePng({ width: 30, height: 30, minBytes: 2000 })).ok).toBe(false);
    expect(prepareLogo(makePng({ width: 5000, height: 200, minBytes: 2000 })).ok).toBe(false);
    expect(prepareLogo(new Uint8Array(LOGO_MAX_BYTES + 1)).ok).toBe(false);
  });
  it('one file per shop, under logos/, and an address that changes when the logo does', () => {
    expect(logoPath('r1', 'image/png')).toBe('logos/r1.png');
    expect(logoPath('r1', 'image/jpeg')).toBe('logos/r1.jpg');
    expect(logoUrl('https://x', 'r1', '2026-12-04T09:00:00Z')).not.toBe(logoUrl('https://x', 'r1', '2026-12-05T09:00:00Z'));
  });
  it('only the signed-in Stellar shop can set its own, and only while shops can send requests', () => {
    const r = src('app/api/review-requests/logo/route.ts');
    expect(r.match(/if \(!shopRequestsEnabled\(\)\) return NextResponse\.json\(\{ error: 'Not found' \}, \{ status: 404 \}\);/g)!.length).toBe(2);
    expect(r).toMatch(/\.eq\('user_id', userId\)/);
    expect(r).not.toMatch(/body\.retailerId|searchParams\.get\('retailer/);
    expect(src('app/api/shop-logo/[retailerId]/route.ts')).toMatch(/if \(!UUID\.test\(params\.retailerId/);
  });
});

describe('the shop\'s page on a phone, and "Sent"', () => {
  const page = src('components/stellar/ReviewRequests.tsx');
  it('a full-width choice, a real button for the file, and a reason under any button that cannot be pressed', () => {
    expect(page).toMatch(/className="sl-seg"/);
    expect(page).toMatch(/className="sl-btn sl-btn--quiet sl-btn--block-phone sl-file"/);
    expect(page).toContain('Add an email address to check it.');
    expect(page).toContain('Choose a file to check it.');
    expect(page).toContain('Tick the box above to send.');
  });
  it('after sending: a clear "Sent", who it went to, and a way to ask more', () => {
    expect(page).toMatch(/<h1 className="sl-h1">Sent<\/h1>/);
    expect(page).toContain('Ask more customers');
    expect(page).toMatch(/role="status"/);
  });
  it('"See the email" shows the email as the customer gets it, in a sandboxed frame', () => {
    expect(page).toMatch(/<iframe title="The email your customer gets" sandbox="" srcDoc=\{preview\.sample\.html\}/);
  });
});

describe('what the page says Tarkett sees matches the terms', () => {
  it('never "Tarkett never sees any of this": it sees totals across at least three shops, never customers or lists', () => {
    const page = src('components/stellar/ReviewRequests.tsx');
    expect(page).not.toContain('Tarkett never sees any of this');
    expect(page).toContain('Tarkett never sees your customers or your list: only totals added up across at least three shops.');
  });
});
