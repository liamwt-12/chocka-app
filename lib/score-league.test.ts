import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { scoreLeague, shopPlace, leagueEligible, scoreLeagueEnabled, MIN_LEAGUE_SHOPS, type LeagueShop } from './score-league';
import { StellarPlace } from '@/components/stellar/Place';
import { LEAGUE_RETAILER_COLUMNS } from './console-data';

const now = new Date('2026-12-15T12:00:00Z');
const shop = (n: number, eligible = true): LeagueShop => ({ retailerId: `r${n}`, profileId: `p${n}`, name: `Example Shop ${n}`, town: `Town ${n}`, eligible });
const snap = (n: number, measuredAt: string, total: number) => ({ profileId: `p${n}`, measuredAt, total });
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('the score league', () => {
  it('ranks live shops on a confirmed listing only', () => {
    expect(leagueEligible(true, null)).toBe(true);
    expect(leagueEligible(true, 'Check listing')).toBe(false); // an unverified match is never ranked
    expect(leagueEligible(false, null)).toBe(false);
    const l = scoreLeague([shop(1), shop(2, false)], [snap(1, '2026-12-01T00:00:00Z', 40), snap(2, '2026-12-01T00:00:00Z', 90)], now);
    expect(l.rows.map((r) => r.retailerId)).toEqual(['r1']);
  });

  it('uses each shop\'s latest connected score, carried forward, with ties sharing a place', () => {
    const l = scoreLeague([shop(1), shop(2), shop(3), shop(4)], [
      snap(1, '2026-10-02T00:00:00Z', 30), snap(1, '2026-12-02T00:00:00Z', 60),
      snap(2, '2026-11-02T00:00:00Z', 60),
      snap(3, '2026-11-20T00:00:00Z', 70), snap(3, '2026-12-20T00:00:00Z', 10), // after now: not counted
      snap(4, '2026-12-05T00:00:00Z', 20),
    ], now);
    expect(l.rows.map((r) => [r.retailerId, r.score, r.position, r.tied])).toEqual([['r3', 70, 1, false], ['r1', 60, 2, true], ['r2', 60, 2, true], ['r4', 20, 4, false]]);
    expect(l.rows.find((r) => r.retailerId === 'r1')!.movement).toBe(1); // 3rd of 3 in November (30), =2nd now
    expect(l.rows.find((r) => r.retailerId === 'r4')!.movement).toBeNull(); // no November score
    expect(l.monthLabel).toBe('December 2026'); expect(l.lastMonthLabel).toBe('November 2026');
  });

  it('never reads the June public-data score', () => {
    for (const f of ['lib/score-league.ts', 'lib/score-league-data.ts']) expect(src(f)).not.toMatch(/match_confidence|scored_at|audit_score|\bband\b/);
    expect(LEAGUE_RETAILER_COLUMNS).not.toMatch(/\bscore\b|band|match_confidence/);
    expect(src('lib/score-league-data.ts')).toMatch(/from\('retailers'\)\.select\(LEAGUE_RETAILER_COLUMNS\)/);
    expect(src('lib/score-league-data.ts')).toMatch(/from\('score_snapshots'\)/);
  });
});

describe('what a shop is told', () => {
  // Ten live shops with scores in November and December; shop 1 falls, shop 3 rises.
  const ten = Array.from({ length: 10 }, (_, i) => shop(i + 1));
  const pts = [
    snap(1, '2026-11-02T00:00:00Z', 95), snap(1, '2026-12-02T00:00:00Z', 55),
    snap(2, '2026-11-02T00:00:00Z', 70),
    snap(3, '2026-11-02T00:00:00Z', 10), snap(3, '2026-12-03T00:00:00Z', 99),
    ...[4, 5, 6, 7, 8, 9, 10].map((n) => snap(n, '2026-11-02T00:00:00Z', 20 + n)),
  ];
  it('its own place and movement, once it has scores in two months and at least ten shops are ranked', () => {
    const l = scoreLeague(ten, pts, now);
    expect(shopPlace(l, 'r1')).toEqual({ ranked: true, lines: ['3rd of 10 shops in the network this month.', 'Down 2 places since November.'] });
    expect(shopPlace(l, 'r3')).toEqual({ ranked: true, lines: ['1st of 10 shops in the network this month.', 'Up 9 places since November.'] });
  });
  it('a plain message otherwise: one month of scores, too few shops, or not ranked', () => {
    const withNew = scoreLeague([...ten, shop(11)], [...pts, snap(11, '2026-12-01T00:00:00Z', 99)], now);
    expect(shopPlace(withNew, 'r11').ranked).toBe(false); // one month of scores
    expect(shopPlace(scoreLeague(ten.slice(0, 9), pts, now), 'r1').ranked).toBe(false); // nine shops: too few
    expect(MIN_LEAGUE_SHOPS).toBe(10);
    expect(shopPlace(scoreLeague([shop(1, false), ...ten.slice(1)], pts, now), 'r1').lines[0]).toMatch(/^Your place among the shops in the network shows here once/);
  });
  it('never names another shop or gives its score, in the words or on the page', () => {
    const l = scoreLeague(ten, pts, now);
    const html = renderToStaticMarkup(createElement(StellarPlace, { place: shopPlace(l, 'r1') }));
    expect(html).not.toMatch(/Example Shop|Town \d|\b(55|70|95|99)\b/);
    expect(html).toContain('No other shop sees your score or your place.');
  });
  it('off unless SCORE_LEAGUE=on; the dashboard sends only the shop\'s own place, for Stellar', () => {
    expect(scoreLeagueEnabled({})).toBe(false); expect(scoreLeagueEnabled({ SCORE_LEAGUE: 'on' })).toBe(true);
    const route = src('app/api/dashboard/route.ts');
    expect(route).toMatch(/if \(scoreLeagueEnabled\(\) && \(user as any\)\.tenants\?\.slug === 'stellar' && user\.tenant_id\)/);
    expect(route).toMatch(/place = await loadShopPlace\(/);
    expect(src('lib/score-league-data.ts')).toMatch(/return shopPlace\(league, retailerId\);\n\}/);
  });
});
