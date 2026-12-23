/**
 * What a shop's listing score could reach if the jobs WE can do were done. Pure.
 *
 * NOT A FORECAST. It adds up points already in the scoring rules (lib/audit.ts) for
 * checks this shop has not met, using the checks stored with its latest score. It says
 * nothing about calls, visits or customers.
 *
 * Only jobs we can do count. Photos, holiday hours, a website and the like are the
 * shop's own (MANUAL in lib/audit.ts). So are opening hours: we only pass on what it tells us.
 */
export interface ReachGain { key: string; label: string; points: number }
export interface Reach { score: number; measuredOn: string; gains: ReachGain[] }

const WE_CAN: Record<string, string> = {
  description: 'A fuller description', services: 'Services listed', categories: 'More categories',
  posts: 'A post in the last 30 days', reviews: 'A reply to every review',
};

/** Null when the stored checks are missing, or do not add up to the score on the page: nothing is guessed. */
export function couldReach(snapshot: { total: number; checks: unknown; measured_at: string } | null | undefined, latestScore: number | null): Reach | null {
  if (!snapshot || latestScore === null || snapshot.total !== latestScore || !Array.isArray(snapshot.checks) || !snapshot.checks.length) return null;
  const checks = snapshot.checks as Array<{ key: string; score: number; max: number; detail?: string }>;
  if (checks.some((c) => typeof c?.score !== 'number' || typeof c?.max !== 'number') || checks.reduce((n, c) => n + c.score, 0) !== latestScore) return null;
  const gains = checks
    // A shop with no reviews has none to reply to.
    .filter((c) => WE_CAN[c.key] && c.score < c.max && !(c.key === 'reviews' && /^No reviews/.test(c.detail || '')))
    .map((c) => ({ key: c.key, label: WE_CAN[c.key], points: c.max - c.score })).sort((a, b) => b.points - a.points);
  return { score: Math.min(100, latestScore + gains.reduce((n, g) => n + g.points, 0)), measuredOn: snapshot.measured_at.slice(0, 10), gains };
}
