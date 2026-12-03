/**
 * The score block on a connected Stellar shop's Home. No hooks, so it renders anywhere.
 *
 * Only the CONNECTED score is ever shown here: audit_score (when the shop connected)
 * and audit_score_after (the latest measure), on the floor of tiles. The June
 * public-data score is never shown to a shop: it is a different measurement, kept
 * on /admin/pilot for operators only. Until the first connected score exists, a calm
 * neutral line says when it will appear.
 */
import { Eyebrow, BigScore, Floor } from './ui';

export interface HomeLive { now: number; start: number | null }

/** The connected score from the dashboard's profile, or null before the first one. */
export function stellarHomeLive(p: { audit_score?: number | null; audit_score_after?: number | null } | null | undefined): HomeLive | null {
  const now = p?.audit_score_after ?? p?.audit_score ?? null;
  return now !== null ? { now, start: p?.audit_score ?? null } : null;
}

export const FIRST_SCORE_WAITING = 'Your first score appears here once we have read your listing.';

export function StellarHomeScore({ live }: { live: HomeLive | null }) {
  return (
    <section className="sl-section" aria-labelledby="score-h">
      {live ? (
        <>
          <Eyebrow as="h2"><span id="score-h">Your listing now</span></Eyebrow>
          <BigScore n={live.now} size="md" />
          <Floor now={live.now} start={live.start} />
        </>
      ) : (
        <>
          <Eyebrow as="h2"><span id="score-h">Your score</span></Eyebrow>
          <p className="sl-p" style={{ marginTop: 12 }}>{FIRST_SCORE_WAITING}</p>
        </>
      )}
    </section>
  );
}
