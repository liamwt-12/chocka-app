/**
 * The rules behind the console's pictures, pure: which way an arrow points, how far
 * each shop's dot is shaded, where the ads were, and what a chart's scale is.
 *
 * NOTHING HERE MAKES A FIGURE UP. A month that is not held in full is a gap, never a
 * nought and never a guess. An arrow says which way a figure moved, not why.
 */
import { REPORTING_LAG_DAYS } from './metrics';
import { movedEnough, percentOf, MIN_BASE_ACTIONS } from './year-on-year';
import type { RolloutShop } from './console-rollout';

// ── Arrows ───────────────────────────────────────────────────────────────────

export type Way = 'up' | 'down' | 'level' | 'few';
/** The same thresholds as the league's "Rising" and "Falling" (lib/league.ts): 5% and at least 3 more or fewer. */
export function wayOf(before: number, now: number): Way {
  if (before < MIN_BASE_ACTIONS) return 'few';
  const p = percentOf(before, now);
  return !movedEnough(before, now) || Math.abs(p) < 5 ? 'level' : p > 0 ? 'up' : 'down';
}
export const WAY_WORDS: Record<Way, string> = { up: 'Up on', down: 'Down on', level: 'Level with', few: 'Too few to compare with' };

// ── One dot a shop ───────────────────────────────────────────────────────────

/** How far a shop has got, 0 (on the list) to 5 (first post approved): the furthest step it has reached. Null: the links could not be read, so not known. */
export function stageOf(s: RolloutShop, linksKnown = true): number | null {
  if (s.participating) return s.firstPostApprovedAt ? 5 : s.scoreAtActivation !== null ? 4 : 3;
  if (!linksKnown) return null;
  return s.linkOpened ? 2 : s.linkMade ? 1 : 0;
}

// ── Ads ──────────────────────────────────────────────────────────────────────

export interface AdPeriod { from: string; to: string; /** No end date, or one still to come. */ running: boolean }
export interface AdBand { from: string; to: string; shops: number }

/** The days a shop's ads ran, up to today. Null with no start date, or one still to come. */
export function adPeriod(start: string | null | undefined, end: string | null | undefined, today: string): AdPeriod | null {
  if (!start || start > today || (end && end < start)) return null;
  const running = !end || end > today;
  return { from: start, to: running ? today : end!, running };
}

const nextDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const dayBefore = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Many shops' ads as bands that do not overlap, each with how many shops had ads then. */
export function adBands(periods: Array<{ from: string; to: string }>): AdBand[] {
  const edges = Array.from(new Set(periods.flatMap((p) => [p.from, nextDay(p.to)]))).sort();
  const out: AdBand[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const shops = periods.filter((p) => p.from <= edges[i] && p.to >= edges[i]).length;
    if (!shops) continue;
    const last = out[out.length - 1];
    if (last && last.shops === shops && nextDay(last.to) === edges[i]) last.to = dayBefore(edges[i + 1]);
    else out.push({ from: edges[i], to: dayBefore(edges[i + 1]), shops });
  }
  return out;
}

// ── Where things go on a chart ───────────────────────────────────────────────

/** The months along the bottom: every whole month shown, then on to the month we are in. */
export function axisMonths(first: string, today: string): string[] {
  const out: string[] = [];
  let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7));
  for (let key = first; key <= today.slice(0, 7) && out.length < 40; ) { out.push(key); m++; if (m > 12) { m = 1; y++; } key = `${y}-${String(m).padStart(2, '0')}`; }
  return out;
}

/** A month that is still running, or that Google has not finished revising. A later gap in a finished month is a gap, not "not finished". */
export function monthOpen(month: string, today: string): boolean {
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0 + REPORTING_LAG_DAYS)).toISOString().slice(0, 10);
  return end > today;
}

/** Why a month has no figure. */
export const whyNone = (month: string, today: string) => (monthOpen(month, today) ? 'not finished yet' : 'not held in full');

/** Where a day falls, in months from the left edge. Null when it is off the chart. */
export function placeOf(day: string, axis: string[]): number | null {
  const i = axis.indexOf(day.slice(0, 7));
  if (i < 0) return null;
  const days = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
  return i + (Number(day.slice(8, 10)) - 1) / days;
}

/** A band cut to the chart, in months from the left edge. Its last day is included. */
export function bandPlace(b: { from: string; to: string }, axis: string[]): { from: number; to: number } | null {
  if (!axis.length || b.to.slice(0, 7) < axis[0] || b.from.slice(0, 7) > axis[axis.length - 1]) return null;
  const end = nextDay(b.to);
  return { from: placeOf(b.from, axis) ?? 0, to: placeOf(end, axis) ?? axis.length };
}

/** Whole-number steps from nought to just above the largest value. Always from nought, so a small move never looks like a large one. */
export function scaleFor(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 4, pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= rough && Number.isInteger(s)) ?? Math.ceil(rough));
  const out = [0];
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

/** Half the months below this: one busy week can move the line, and the chart says so. */
export const SMALL_NUMBERS = 50;
export function smallNumbers(values: number[]): boolean {
  if (!values.length) return false;
  return [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] < SMALL_NUMBERS;
}
