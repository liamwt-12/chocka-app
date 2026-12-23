'use client';
/**
 * The console's pictures, drawn in the page with no chart library. Presentation only:
 * the rules are in lib/console-visual.ts. Colours are the --cv- tokens in app/stellar.css,
 * and no meaning is ever carried by colour alone: there is always a word, a shape or a number.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { Sums, MonthLine } from '@/lib/console-figures';
import { axisMonths, bandPlace, placeOf, scaleFor, WAY_WORDS, type Way } from '@/lib/console-visual';

export const num = (n: number) => n.toLocaleString('en-GB');
export type Figure = keyof Sums | 'actions';
export const FIGURES: Array<[keyof Sums, string]> = [['views', 'Seen on Google'], ['calls', 'Calls'], ['directions', 'Directions'], ['websiteClicks', 'Website clicks']];
/** `actions`: calls, direction requests and website clicks together. */
export const valueOf = (s: Sums, f: Figure) => (f === 'actions' ? s.calls + s.directions + s.websiteClicks : s[f]);
const shortMonth = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const longMonth = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Which way, as a shape and a word. Grey until every shop counted has been with us for all of the weeks. */
export function Arrow({ way, settled, than }: { way: Way; settled: boolean; than: string }) {
  return (
    <span className={`cv-arrow${settled && way !== 'few' ? ' cv-arrow--settled' : ''}`}>
      {way !== 'few' && <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">{way === 'level' ? <path d="M2 6h12v4H2z" /> : <path d={way === 'up' ? 'M8 2l6 10H2z' : 'M8 14L2 4h12z'} />}</svg>}
      {WAY_WORDS[way]} {than}
    </span>
  );
}

/** Runs of months with no gap between them, so a month not held breaks the line. */
function runs(points: Array<[number, number] | null>): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = []; let open: Array<[number, number]> | null = null;
  for (const p of points) { if (!p) { open = null; continue; } if (!open) { open = []; out.push(open); } open.push(p); }
  return out;
}
const path = (run: Array<[number, number]>) => run.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** A small line with no scale of its own: the shape only, from nought. The figures are beside it. */
export function Spark({ months, figure, label }: { months: MonthLine[]; figure: Figure; label: string }) {
  if (months.length < 2) return null;
  const axis = axisMonths(months[0].month, `${months[months.length - 1].month}-28`), by = new Map(months.map((m) => [m.month, valueOf(m, figure)]));
  const max = Math.max(1, ...Array.from(by.values())), W = 160, H = 40, x = (i: number) => 4 + (i * (W - 8)) / Math.max(1, axis.length - 1), y = (v: number) => H - 4 - (v / max) * (H - 8);
  const pts = axis.map((m, i) => (by.has(m) ? [x(i), y(by.get(m)!)] as [number, number] : null)), end = pts[pts.length - 1]!;
  return <svg className="cv-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>{runs(pts).map((r, i) => <path key={i} className="cv-line cv-draw" pathLength={1} d={path(r)} />)}<circle className="cv-end" cx={end[0]} cy={end[1]} r="4" /></svg>;
}

export interface Band { from: string; to: string; label: string }

/**
 * One figure, month by month. Solid: this year. Dashed: the same months last year.
 * Shaded: while ads ran. A line up the chart: the day a shop joined.
 */
export function TrendChart({ months, figure, name, today, joins, bands, across }: { /** Oldest first. */ months: MonthLine[]; figure: Figure; name: string; today: string; joins: string[]; bands: Band[]; across: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [at, setAt] = useState<number | undefined>(undefined);
  const hatch = useId().replace(/:/g, '');
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const see = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width)))); see.observe(el); return () => see.disconnect();
  }, []);
  if (!months.length) return null;

  const axis = axisMonths(months[0].month, today), by = new Map(months.map((m) => [m.month, m]));
  const L = 56, R = 12, T = 34, B = 34, H = width < 520 ? 280 : 340, slot = (width - L - R) / axis.length;
  const value = (m: string) => { const p = by.get(m); return p ? valueOf(p, figure) : null; };
  const last = (m: string) => { const p = by.get(m)?.lastYear; return p ? valueOf(p, figure) : null; };
  const ticks = scaleFor(Math.max(0, ...axis.map((m) => value(m) ?? 0), ...axis.map((m) => last(m) ?? 0))), top = ticks[ticks.length - 1];
  const X = (place: number) => L + place * slot, Y = (v: number) => T + (1 - v / top) * (H - T - B);
  const pts = (of: (m: string) => number | null) => axis.map((m, i) => { const v = of(m); return v === null ? null : [X(i + 0.5), Y(v)] as [number, number]; });
  const now = pts(value), then = pts(last), every = Math.max(1, Math.ceil(64 / slot));
  const newest = axis.indexOf(months[months.length - 1].month), open = axis.slice(newest + 1);
  const shown = Math.min(at ?? newest, axis.length - 1), m = axis[shown], v = value(m), ly = last(m);
  const days = Array.from(new Set(joins)).sort(), marks = days.map((d) => placeOf(d, axis)).filter((p): p is number => p !== null), first = marks.length && placeOf(days[0], axis) !== null ? marks[0] : null;
  const drawn = bands.map((b) => ({ ...b, place: bandPlace(b, axis) })).filter((b) => b.place);
  const pick = (clientX: number, el: Element) => { const r = el.getBoundingClientRect(); setAt(Math.max(0, Math.min(axis.length - 1, Math.floor((((clientX - r.left) / r.width) * width - L) / slot)))); };
  const inBand = drawn.filter((b) => b.from.slice(0, 7) <= m && b.to.slice(0, 7) >= m);

  return (
    <figure className="cv-chart">
      <ul className="cv-key">
        <li><svg width="28" height="12" aria-hidden="true"><path className="cv-line" d="M1 6H27" /></svg>{name}</li>
        {then.some(Boolean) && <li><svg width="28" height="12" aria-hidden="true"><path className="cv-last" d="M1 6H27" /></svg>The same month last year</li>}
        {drawn.length > 0 && <li><svg width="28" height="16" aria-hidden="true"><rect className="cv-band" width="28" height="16" /></svg>{Array.from(new Set(drawn.map((b) => b.label))).slice(0, 1).map((l) => (drawn.every((b) => b.label === l) ? l : 'While ads ran'))}</li>}
      </ul>
      <div ref={box} className="cv-box" tabIndex={0} role="group" aria-label={`${name}, month by month, ${across}. Use the left and right arrow keys to read each month.`}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setAt(Math.max(0, Math.min(axis.length - 1, shown + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true" onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(undefined); }}>
          <defs><pattern id={hatch} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path className="cv-hatch" d="M0 0V8" /></pattern></defs>
          {open.length > 0 && <rect className="cv-open" x={X(newest + 1)} y={T} width={slot * open.length} height={H - T - B} />}
          {drawn.map((b, i) => <g key={i}><rect className="cv-band" x={X(b.place!.from)} y={T} width={Math.max(3, (b.place!.to - b.place!.from) * slot)} height={H - T - B} /><rect fill={`url(#${hatch})`} x={X(b.place!.from)} y={T} width={Math.max(3, (b.place!.to - b.place!.from) * slot)} height={H - T - B} /></g>)}
          {ticks.map((t) => <g key={t}><path className={t ? 'cv-grid' : 'cv-axis'} d={`M${L} ${Y(t)}H${width - R}`} /><text className="cv-text" x={L - 8} y={Y(t) + 5} textAnchor="end">{num(t)}</text></g>)}
          {axis.map((k, i) => ((newest - i) % every === 0 && X(i + 0.5) - 26 >= 0 ? <text key={k} className="cv-text" x={Math.min(X(i + 0.5), width - 26)} y={H - 10} textAnchor="middle">{shortMonth(k)}</text> : null))}
          {marks.map((p, i) => <path key={i} className={i ? 'cv-join cv-join--more' : 'cv-join'} d={i ? `M${X(p)} ${H - B - 14}V${H - B}` : `M${X(p)} ${T - 6}V${H - B}`} />)}
          {first !== null && <text className="cv-text cv-text--strong" x={X(first)} y={T - 14} textAnchor={X(first) > width / 2 ? 'end' : 'start'}>Stellar joined</text>}
          {first !== null && X(first) - L > 260 && <text className="cv-text" x={L} y={T - 14}>Before joining</text>}
          <path className="cv-cross" d={`M${X(shown + 0.5)} ${T}V${H - B}`} />
          {runs(then).map((r, i) => <path key={i} className="cv-last" d={path(r)} />)}
          {runs(now).map((r, i) => <path key={i} className="cv-line cv-draw" pathLength={1} d={path(r)} />)}
          {then[shown] && <circle className="cv-dot-last" cx={then[shown]![0]} cy={then[shown]![1]} r="4" />}
          {now.map((p, i) => (p && (i === shown || (!now[i - 1] && !now[i + 1])) ? <circle key={i} className="cv-end" cx={p[0]} cy={p[1]} r="5" /> : null))}
        </svg>
      </div>
      <p className="cv-read" aria-live="polite"><span className="sl-strong">{longMonth(m)}: {v === null ? (m > months[months.length - 1].month ? 'not finished yet' : 'not held in full') : num(v)}</span>{v !== null && <span className="sl-muted">. {ly === null ? 'We do not hold the same month last year in full' : `The same month last year: ${num(ly)}`}</span>}.{inBand.length > 0 && <span className="sl-muted"> {inBand[0].label}.</span>}</p>
      {first !== null && <figcaption className="sl-p sl-muted">{marks.length === 1 ? `Stellar joined on ${dayMonth(days[0])}. Everything before the line is from before joining.` : `The first shop joined on ${dayMonth(days[0])}, and each short line marks another. Everything before the first line is from before any of them joined.`}</figcaption>}
    </figure>
  );
}

/** A score out of 100 as a bar, with the number. The striped part is what it could reach, when that is known. */
export function ScoreBar({ score, reach = null }: { score: number | null; reach?: number | null }) {
  if (score === null) return <span className="sl-muted">No score yet</span>;
  const more = reach !== null && reach > score ? reach : null;
  return <span className="cv-score"><span className="cv-track" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />{more && <i className="cv-reach" style={{ width: `${Math.min(100, more) - score}%` }} />}</span><span><b>{score}</b><span className="sl-muted"> of 100{more ? `, could reach ${more}` : ''}</span></span></span>;
}

/** A score as a ring. `from`: the part already there, so the rest is drawn as stripes. */
export function ScoreRing({ score, from }: { score: number; from?: number }) {
  const r = 46, round = 2 * Math.PI * r, part = (n: number) => (Math.max(0, Math.min(100, n)) / 100) * round;
  return (
    <svg className="cv-ring" viewBox="0 0 112 112" width="112" height="112" role="img" aria-label={`${score} out of 100`}>
      <circle className="cv-ring-track" cx="56" cy="56" r={r} />
      {from !== undefined && <circle className="cv-ring-reach" cx="56" cy="56" r={r} strokeDasharray={`${part(score)} ${round}`} transform="rotate(-90 56 56)" />}
      <circle className="cv-ring-fill" cx="56" cy="56" r={r} strokeDasharray={`${part(from ?? score)} ${round}`} transform="rotate(-90 56 56)" />
      <text x="56" y="69" textAnchor="middle" className="cv-ring-n">{score}</text>
    </svg>
  );
}

/** A full bar is at least this many per cent (the league's "Strong rise"), so a small change never looks like a large one. */
const FULL_BAR = 25;
/** A change on last year either side of a middle line: right is up, left is down, and the number says which. */
export function ChangeBar({ change, most }: { change: number; most: number }) {
  const full = Math.max(FULL_BAR, most), w = (Math.min(Math.abs(change), full) / full) * 50;
  return <span className="cv-change" aria-hidden="true"><i className={change < 0 ? 'cv-change-down' : ''} style={{ width: `${w}%`, left: change < 0 ? `${50 - w}%` : '50%' }} /></span>;
}

const ICONS: Record<string, string> = {
  link_made: 'M8 12h8M10 8H7a4 4 0 000 8h3M14 8h3a4 4 0 010 8h-3', opened: 'M3 8l9 6 9-6M3 8v11h18V8l-9-5z', not_opened: 'M3 6h18v12H3zM3 6l9 7 9-7',
  tried: 'M12 7v6M12 16v1M12 3l10 18H2z', bounced: 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10', connected: 'M5 12l5 5L20 7', first_score: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  post_approved: 'M4 4h16v16H4zM8 12l3 3 5-6', listing: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', post: 'M4 5h16v14H4zM8 9h8M8 13h5', reply: 'M4 5h16v11H10l-5 4v-4H4z',
};
/** Always beside the words it stands for, never in place of them. */
export function Icon({ kind }: { kind: string }) {
  return <svg className="cv-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[kind] ?? ICONS.connected} /></svg>;
}
