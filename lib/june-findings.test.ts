import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { juneFindings } from './june-findings';

const high = { match_confidence: 'high', has_website: true, photo_count: 10, review_count: 80 };

describe('juneFindings', () => {
  it('says nothing for a listing with nothing to note', () => {
    expect(juneFindings(high)).toEqual([]);
  });

  it('notes a missing website, few photos and few reviews, in that order', () => {
    expect(juneFindings({ ...high, has_website: false, photo_count: 2, review_count: 8 })).toEqual([
      'No website was linked from your listing.',
      '2 photos were showing on your listing.',
      'Your listing had 8 Google reviews.',
    ]);
  });

  it('words zero and one plainly', () => {
    expect(juneFindings({ ...high, photo_count: 0, review_count: 0 })).toEqual([
      'No photos were showing on your listing.',
      'Your listing had no Google reviews yet.',
    ]);
    expect(juneFindings({ ...high, photo_count: 1, review_count: 1 })).toEqual([
      '1 photo was showing on your listing.',
      'Your listing had 1 Google review.',
    ]);
  });

  it('treats 5 or more photos and 20 or more reviews as nothing to note', () => {
    expect(juneFindings({ ...high, photo_count: 5, review_count: 20 })).toEqual([]);
  });

  it('says nothing unless the June record was matched with high confidence', () => {
    const gaps = { has_website: false, photo_count: 0, review_count: 0 };
    for (const m of ['review', 'not_found', null, undefined]) expect(juneFindings({ ...gaps, match_confidence: m as any })).toEqual([]);
    expect(juneFindings(null)).toEqual([]);
  });

  it('never says more than three things, never a number out of 100, a rating or opening hours', () => {
    const all = juneFindings({ ...high, has_website: false, photo_count: 0, review_count: 3 });
    expect(all.length).toBeLessThanOrEqual(3);
    for (const f of all) expect(f).not.toMatch(/out of 100|score|rating|star|hours|only|poor|weak|low|free/i);
  });
});

describe('the Stellar invite page', () => {
  const src = readFileSync(resolve(__dirname, '../components/stellar/Invite.tsx'), 'utf8');
  it('shows no score', () => {
    expect(src).not.toMatch(/BigScore|juneScore|Scored in June/);
  });
});
