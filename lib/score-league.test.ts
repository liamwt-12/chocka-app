import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { scoreLeague, leagueEligible, scoreLeagueEnabled, type LeagueShop } from './score-league';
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
    expect(src('lib/score-league.ts')).not.toMatch(/match_confidence|scored_at|audit_score|\bband\b/);
    expect(LEAGUE_RETAILER_COLUMNS).not.toMatch(/\bscore\b|band|match_confidence/);
    expect(src('lib/console-data.ts')).toMatch(/scoreLeague\(leagueShops, \(snaps \|\| \[\]\)/);
  });
});

describe('shops never see the league (Tarkett console only)', () => {
  it('no shop-facing league code exists', () => {
    expect(existsSync(resolve(__dirname, 'score-league-data.ts'))).toBe(false);
    expect(existsSync(resolve(__dirname, '../components/stellar/Place.tsx'))).toBe(false);
    expect(src('lib/score-league.ts')).not.toMatch(/shopPlace|MIN_LEAGUE_SHOPS|in the network this month/);
  });
  it('Home and the shop\'s dashboard data carry no league or place', () => {
    expect(src('components/stellar/Home.tsx')).not.toMatch(/Place|league/i);
    const route = src('app/api/dashboard/route.ts');
    expect(route).not.toMatch(/score-league|scoreLeague|place[,:]/);
  });
  it('off unless SCORE_LEAGUE=on, and then only in the console', () => {
    expect(scoreLeagueEnabled({})).toBe(false); expect(scoreLeagueEnabled({ SCORE_LEAGUE: 'on' })).toBe(true);
    expect(src('app/console/console-client.tsx')).toContain('Shops never see the league.');
  });
});
