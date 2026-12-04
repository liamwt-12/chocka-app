/**
 * A shop's own logo for the top of its review request emails (release 7). Optional:
 * without one the email shows the shop's name. Checked like a photo (JPEG or PNG by
 * its actual bytes, within size limits, every hidden detail removed, refused if any
 * remains), but smaller images are fine: a logo can be small.
 */
import { cleanImage, remainingMetadata, ImageError, type CleanImage } from './image-metadata';

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MIN_BYTES = 200;
export const LOGO_MIN_SIDE = 48;
export const LOGO_MAX_SIDE = 4000;
export const LOGO_FOLDER = 'logos';

export type PreparedLogo = { ok: true; image: CleanImage } | { ok: false; error: string };

export function prepareLogo(input: Uint8Array): PreparedLogo {
  if (input.length > LOGO_MAX_BYTES) return { ok: false, error: 'That logo is too big. It needs to be under 2 MB.' };
  if (input.length < LOGO_MIN_BYTES) return { ok: false, error: 'That file is too small to be a logo.' };
  let image: CleanImage;
  try { image = cleanImage(input); } catch (err) {
    if (err instanceof ImageError) return { ok: false, error: err.message === 'not a JPEG or PNG' ? 'Logos need to be PNG or JPEG files.' : 'We could not read that logo. Try saving it again, or use a different one.' };
    throw err;
  }
  if (Math.min(image.width, image.height) < LOGO_MIN_SIDE) return { ok: false, error: `That logo is too small. It needs to be at least ${LOGO_MIN_SIDE} pixels each way.` };
  if (Math.max(image.width, image.height) > LOGO_MAX_SIDE) return { ok: false, error: 'That logo is too large in size. Try a smaller version.' };
  if (remainingMetadata(image.bytes).length) return { ok: false, error: 'We could not make that logo safe to store. Try a different one.' };
  return { ok: true, image };
}

/** Where a shop's logo is stored (one per shop; a new one replaces the old). */
export function logoPath(retailerId: string, contentType: string): string {
  return `${LOGO_FOLDER}/${retailerId}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
}

/** The public address an email loads the logo from, with a version so a new logo is not cached as the old. */
export function logoUrl(appUrl: string, retailerId: string, updatedAt: string | null | undefined): string {
  return `${appUrl}/api/shop-logo/${retailerId}${updatedAt ? `?v=${Date.parse(updatedAt) || 0}` : ''}`;
}
