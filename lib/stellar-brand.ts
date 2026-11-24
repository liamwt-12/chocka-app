/**
 * Stellar Local brand constants. Stellar only: nothing here is read on the Chocka host.
 *
 * Brand book (Stellar Brand Book v13), the rules this follows:
 *   - logo black or white only, never below 62px wide on screen
 *   - clear space round the logo: the book says the width of the E (primary lockup)
 *     and the height of the E (secondary lockup). We use the height, the larger, so
 *     both rules hold. It is applied as padding by <Logo>.
 *   - the secondary lockup ("A BRAND BY Tarkett") only where Tarkett's endorsement
 *     matters: the invite, sign-in and the monthly report
 *   - Lato Light, Regular, Semibold and Bold
 *   - black and white first; cream and grey sparingly
 *   - square corners, no gradients, no drop shadows
 *   - the star and the E as graphic elements; icons round, 1pt outline, 35px minimum
 */

/**
 * THE LOGO SWAP POINT.
 * When the primary lockup and the official white files arrive, put them in
 * public/brand/stellar/ and change these paths. Nothing else needs to change.
 *
 * `app` is what the signed-in screens use. It should become the PRIMARY lockup;
 * until we have it, it is the secondary lockup like `endorsed`.
 * The white files are the black paths recoloured, not official artwork.
 */
export const STELLAR_LOGO = {
  endorsed: { black: '/brand/stellar/logo-secondary-black.svg', white: '/brand/stellar/logo-secondary-white.svg' },
  app: { black: '/brand/stellar/logo-secondary-black.svg', white: '/brand/stellar/logo-secondary-white.svg' },
  /** Width / height of the artwork, so the image never reflows while it loads. */
  ratio: 669.1 / 193.35,
  /** The height of the letter E as a share of the lockup's width (85.3 / 669.1). */
  clearSpace: 85.3 / 669.1,
  alt: 'Stellar, a brand by Tarkett',
} as const;

export const STELLAR_STAR = { black: '/brand/stellar/star-black.svg', white: '/brand/stellar/star-white.svg' } as const;
export const STELLAR_E = { black: '/brand/stellar/e-mark-black.svg', white: '/brand/stellar/e-mark-white.svg' } as const;

/**
 * Colours. Charcoal is UNCONFIRMED: the brand book prints RGB 51/51/51 (#333333)
 * and HEX 58595B for the same swatch. #333333 until Tarkett says otherwise.
 */
export const STELLAR_COLOURS = {
  black: '#000000',
  white: '#FFFFFF',
  charcoal: '#333333',
  cream: '#FFDFA4',
  grey: '#D1D3D4',
  /** Errors only. Not a brand colour; 5.6:1 on white. */
  error: '#B4372B',
} as const;

/**
 * The public "How Stellar works" page on stellarlocal.co.uk. Unset until that page
 * is published (it needs Tarkett's agreement first), and while unset nothing links to it.
 */
export function stellarExplainerUrl(): string | null {
  const v = (process.env.STELLAR_EXPLAINER_URL || '').trim();
  return /^https:\/\/[^\s]+$/.test(v) ? v : null;
}

/**
 * The floor of tiles: 100 tiles, one per point of the CONNECTED score.
 *
 * Only ever fed two readings of the same scorer (lib/audit.ts scoreProfile): the
 * score when the shop connected (profiles.audit_score) and the latest measurement
 * (profiles.audit_score_after). Never the June public-data score, which is a
 * different measurement on the same 0 to 100 scale (lib/retailer-score.ts).
 *
 *   base   tiles laid when the shop connected (or all of them if there is no start)
 *   gained tiles laid since, if the score went up
 *   lost   tiles that were there at the start and are not now, if it went down
 */
export interface FloorTiles { base: number; gained: number; lost: number; empty: number; now: number; start: number | null }

export function floorTiles(now: number, start: number | null | undefined): FloorTiles {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const n = clamp(now);
  const s = start === null || start === undefined || !Number.isFinite(start) ? null : clamp(start);
  if (s === null) return { base: n, gained: 0, lost: 0, empty: 100 - n, now: n, start: null };
  const base = Math.min(n, s);
  const gained = Math.max(0, n - s);
  const lost = Math.max(0, s - n);
  return { base, gained, lost, empty: 100 - base - gained - lost, now: n, start: s };
}

/** The sentence under the floor. Plain, no claim about why it moved. */
export function floorCaption(t: FloorTiles): string {
  if (t.start === null) return `${t.now} out of 100. This is your first score with us.`;
  if (t.gained > 0) return `${t.now} out of 100. ${t.start} when you connected, ${t.gained} more since.`;
  if (t.lost > 0) return `${t.now} out of 100. ${t.start} when you connected, ${t.lost} fewer now.`;
  return `${t.now} out of 100, the same as when you connected.`;
}
