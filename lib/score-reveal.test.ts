import { describe, it, expect } from 'vitest';
import { revealPlan } from './score-reveal';
import { scoreProfile } from './audit';

// A bare listing, scored by the real scorer: the reveal must use exactly its checks and weights.
const bare = scoreProfile({ location: { title: 'Example Floors', phoneNumbers: { primaryPhone: '01632 960214' }, websiteUri: 'https://x.invalid', categories: { primaryCategory: { displayName: 'Flooring store' } } }, attributes: null, media: null, reviews: null, posts: null, googleUpdated: null });

describe('the scoring reveal', () => {
  it('lays one tile per point of the 14 real checks: 100 tiles, and exactly the score laid', () => {
    expect(bare.items).toHaveLength(14);
    const { tiles } = revealPlan(bare.items);
    expect(tiles).toHaveLength(100);
    expect(tiles.filter((t) => t.laid)).toHaveLength(bare.score);
  });
  it('lays the floor check by check, in order, each laid tile one step after the last', () => {
    const { tiles, firstStep } = revealPlan(bare.items);
    const laid = tiles.filter((t) => t.laid);
    laid.forEach((t, i) => expect(t.step).toBe(i));
    for (let k = 1; k < laid.length; k++) expect(laid[k].item).toBeGreaterThanOrEqual(laid[k - 1].item);
    expect(firstStep[0]).toBe(0);
  });
  it('never lays more than a check is worth, or fewer than nothing', () => {
    const { tiles } = revealPlan([{ key: 'a', score: 20, maxScore: 15 }, { key: 'b', score: -2, maxScore: 5 }]);
    expect(tiles.filter((t) => t.item === 0 && t.laid)).toHaveLength(15);
    expect(tiles.filter((t) => t.item === 1 && t.laid)).toHaveLength(0);
  });
});
