import { describe, it, expect, afterEach } from 'vitest';
import { floorTiles, floorCaption, stellarExplainerUrl, STELLAR_LOGO } from './stellar-brand';

describe('the floor of tiles', () => {
  it('always lays exactly 100 tiles', () => {
    for (const [now, start] of [[71, 54], [40, 62], [0, null], [100, 100], [55, 55], [130, -4]] as const) {
      const t = floorTiles(now, start);
      expect(t.base + t.gained + t.lost + t.empty).toBe(100);
    }
  });

  it('splits a rise into the score at connection and the points since', () => {
    expect(floorTiles(71, 54)).toMatchObject({ base: 54, gained: 17, lost: 0, empty: 29 });
    expect(floorCaption(floorTiles(71, 54))).toBe('71 out of 100. 54 when you connected, 17 more since.');
  });

  it('shows a fall honestly, as tiles that are no longer there', () => {
    expect(floorTiles(48, 60)).toMatchObject({ base: 48, gained: 0, lost: 12 });
    expect(floorCaption(floorTiles(48, 60))).toBe('48 out of 100. 60 when you connected, 12 fewer now.');
  });

  it('with no starting score, lays only the current one and claims no change', () => {
    const t = floorTiles(63, null);
    expect(t).toMatchObject({ base: 63, gained: 0, lost: 0, start: null });
    expect(floorCaption(t)).not.toMatch(/since|fewer|more/);
  });

  it('keeps every number on the 0 to 100 scale', () => {
    expect(floorTiles(130, -4)).toMatchObject({ now: 100, start: 0, gained: 100 });
  });

  it('never uses a dash or the word free in what it says', () => {
    for (const t of [floorTiles(71, 54), floorTiles(48, 60), floorTiles(63, null), floorTiles(55, 55)]) {
      expect(floorCaption(t)).not.toMatch(/—|–|\bfree\b/i);
    }
  });
});

describe('the explainer link', () => {
  const before = process.env.STELLAR_EXPLAINER_URL;
  afterEach(() => { if (before === undefined) delete process.env.STELLAR_EXPLAINER_URL; else process.env.STELLAR_EXPLAINER_URL = before; });

  it('is off until the page is published and the address is set', () => {
    delete process.env.STELLAR_EXPLAINER_URL;
    expect(stellarExplainerUrl()).toBeNull();
  });
  it('accepts only an https address', () => {
    process.env.STELLAR_EXPLAINER_URL = 'http://stellarlocal.co.uk/how-it-works/';
    expect(stellarExplainerUrl()).toBeNull();
    process.env.STELLAR_EXPLAINER_URL = 'javascript:alert(1)';
    expect(stellarExplainerUrl()).toBeNull();
    process.env.STELLAR_EXPLAINER_URL = ' https://stellarlocal.co.uk/how-it-works/ ';
    expect(stellarExplainerUrl()).toBe('https://stellarlocal.co.uk/how-it-works/');
  });
});

describe('the logo', () => {
  it('uses clear space equal to the height of the E, the larger of the brand book\'s two rules', () => {
    expect(STELLAR_LOGO.clearSpace).toBeGreaterThan(59.5 / 669.1); // the E's width
    expect(STELLAR_LOGO.clearSpace).toBeCloseTo(85.3 / 669.1, 5);
  });
});
