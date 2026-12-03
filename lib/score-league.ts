/**
 * The score league (SCORE_LEAGUE, off). Pure.
 *
 * Who is in it: shops that are live (lib/shop-status.ts, as everywhere) and whose
 * listing is not held waiting for a check, so an unconfirmed match is never ranked.
 * What it ranks: connected scores only (score_snapshots), each shop's latest by the
 * end of the month, carried forward. The June public-data score is a different
 * measurement and is never ranked against them.
 *
 * Tarkett's console sees the whole table. A shop sees only its own place and its
 * movement, once it has scores in two months and there are enough shops to compare;
 * never another shop's name or score.
 */
import type { SnapshotPoint } from './console-extra';

export function scoreLeagueEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.SCORE_LEAGUE || '').trim().toLowerCase() === 'on';
}

/** At least this many ranked shops before a shop is told its place (as for anything else a shop might see). */
export const MIN_LEAGUE_SHOPS = 3;

/** The one rule for who is ranked: live, and not on a listing waiting for a check. */
export function leagueEligible(live: boolean, held: string | null | undefined): boolean {
  return live && !held;
}

export interface LeagueShop { retailerId: string; profileId: string; name: string; town: string | null; eligible: boolean }
export interface LeagueRow {
  retailerId: string; name: string; town: string | null;
  score: number; position: number; tied: boolean;
  lastScore: number | null; lastPosition: number | null;
  /** Places moved since last month: positive is up. null when not ranked last month. */
  movement: number | null;
}
export interface ScoreLeague { month: string; monthLabel: string; lastMonth: string; lastMonthLabel: string; rows: LeagueRow[] }

const label = (m: string) => new Date(`${m}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthStart = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
const prevMonth = (m: string) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7)); return mo === 1 ? `${y - 1}-12-01` : `${y}-${String(mo - 1).padStart(2, '0')}-01`; };

/** Latest score measured before `beforeIso`, or null. */
function latestBefore(points: SnapshotPoint[], beforeIso: string): number | null {
  let best: SnapshotPoint | null = null;
  for (const p of points) if (p.measuredAt < beforeIso && (!best || p.measuredAt > best.measuredAt)) best = p;
  return best ? best.total : null;
}

/** Standard competition ranking: equal scores share a place, and the next place skips. */
function rank(entries: Array<{ id: string; score: number }>): Map<string, { position: number; tied: boolean }> {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  const out = new Map<string, { position: number; tied: boolean }>();
  sorted.forEach((e, i) => {
    const position = sorted.findIndex((x) => x.score === e.score) + 1;
    out.set(e.id, { position, tied: sorted.filter((x) => x.score === e.score).length > 1 });
  });
  return out;
}

export function scoreLeague(shops: LeagueShop[], points: SnapshotPoint[], now: Date = new Date()): ScoreLeague {
  const month = monthStart(now);
  const lastMonth = prevMonth(month);
  const byProfile = new Map<string, SnapshotPoint[]>();
  for (const p of points) byProfile.set(p.profileId, [...(byProfile.get(p.profileId) || []), p]);
  const eligible = shops.filter((s) => s.eligible);
  const nowIso = now.toISOString();
  const thisScores = eligible.map((s) => ({ s, score: latestBefore(byProfile.get(s.profileId) || [], nowIso) })).filter((x) => x.score !== null) as Array<{ s: LeagueShop; score: number }>;
  const lastScores = eligible.map((s) => ({ s, score: latestBefore(byProfile.get(s.profileId) || [], `${month}T00:00:00.000Z`) })).filter((x) => x.score !== null) as Array<{ s: LeagueShop; score: number }>;
  const nowRank = rank(thisScores.map((x) => ({ id: x.s.retailerId, score: x.score })));
  const lastRank = rank(lastScores.map((x) => ({ id: x.s.retailerId, score: x.score })));
  const lastById = new Map(lastScores.map((x) => [x.s.retailerId, x.score]));
  const rows: LeagueRow[] = thisScores.map(({ s, score }) => {
    const r = nowRank.get(s.retailerId)!, l = lastRank.get(s.retailerId) ?? null;
    return { retailerId: s.retailerId, name: s.name, town: s.town, score, position: r.position, tied: r.tied, lastScore: lastById.get(s.retailerId) ?? null, lastPosition: l ? l.position : null, movement: l ? l.position - r.position : null };
  }).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  return { month, monthLabel: label(month), lastMonth, lastMonthLabel: label(lastMonth), rows };
}

const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };

export interface ShopPlace { ranked: boolean; lines: string[] }

/** What one shop is told about its own place. Never another shop's name or score. */
export function shopPlace(league: ScoreLeague, retailerId: string): ShopPlace {
  const row = league.rows.find((r) => r.retailerId === retailerId);
  const notYet = { ranked: false, lines: ['Your place among the shops in the network shows here once your listing has been scored in two months, and there are enough shops to compare.'] };
  if (!row || row.lastPosition === null || league.rows.length < MIN_LEAGUE_SHOPS) return notYet;
  const place = `${row.tied ? 'Joint ' : ''}${ordinal(row.position)} of ${league.rows.length} shops in the network this month.`;
  const lastName = league.lastMonthLabel.split(' ')[0];
  const move = row.movement! > 0 ? `Up ${row.movement} place${row.movement === 1 ? '' : 's'} since ${lastName}.`
    : row.movement! < 0 ? `Down ${-row.movement!} place${row.movement === -1 ? '' : 's'} since ${lastName}.`
    : `The same place as in ${lastName}.`;
  return { ranked: true, lines: [place.charAt(0).toUpperCase() + place.slice(1), move] };
}
