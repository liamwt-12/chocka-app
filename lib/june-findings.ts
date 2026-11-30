/**
 * What the June public data says about a shop's listing, in plain words, for
 * the invite page. Never the score: the June score is for operators only
 * (/admin/pilot), because a shop that has not connected yet should not be
 * handed a number it cannot see the workings of.
 *
 * The June data holds only what Google Places showed to anyone: the rating,
 * how many reviews and photos, and whether a website was linked. So a finding
 * can only be about those. Nothing about opening hours: the June data never
 * recorded them. Nothing about the rating either: any sentence about a star
 * rating reads as a judgement of the shop.
 *
 * Findings are shown only when the June record was matched to the shop's
 * listing with high confidence. A 'review' or 'not_found' match may describe a
 * different business, and telling a shop about someone else's listing is worse
 * than telling it nothing.
 *
 * Places returns at most 10 photos, so a count of 10 means "10 or more"; only
 * a count below PHOTO_FEW is a finding.
 */

export const PHOTO_FEW = 5;
export const REVIEW_FEW = 20;
export const MAX_FINDINGS = 3;

/** The retailer columns the invite page reads. One list, so the page and its checks agree. */
export const JUNE_COLUMNS = 'review_count, photo_count, has_website, match_confidence';

export interface JuneData {
  review_count: number | null;
  photo_count: number | null;
  has_website: boolean | null;
  match_confidence: string | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function juneFindings(r: Partial<JuneData> | null | undefined): string[] {
  if (!r || r.match_confidence !== 'high') return [];
  const out: string[] = [];
  if (r.has_website === false) out.push('No website was linked from your listing.');
  if (typeof r.photo_count === 'number' && r.photo_count < PHOTO_FEW) {
    out.push(r.photo_count === 0 ? 'No photos were showing on your listing.' : `${plural(r.photo_count, 'photo was', 'photos were')} showing on your listing.`);
  }
  if (typeof r.review_count === 'number' && r.review_count < REVIEW_FEW) {
    out.push(r.review_count === 0 ? 'Your listing had no Google reviews yet.' : `Your listing had ${plural(r.review_count, 'Google review', 'Google reviews')}.`);
  }
  return out.slice(0, MAX_FINDINGS);
}
