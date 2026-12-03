/**
 * A shop's own place in the score league, on its Home (SCORE_LEAGUE, off). No hooks.
 * Only the shop's own place and movement: lib/score-league.ts never hands it more.
 */
import { Eyebrow } from './ui';
import type { ShopPlace } from '@/lib/score-league';

export function StellarPlace({ place }: { place: ShopPlace | null | undefined }) {
  if (!place) return null;
  return (
    <section className="sl-section" aria-labelledby="place-h">
      <Eyebrow as="h2"><span id="place-h">Your place in the network</span></Eyebrow>
      {place.ranked
        ? <><p className="sl-h3" style={{ marginTop: 12 }}>{place.lines[0]}</p><p className="sl-p" style={{ marginTop: 6 }}>{place.lines[1]}</p></>
        : <p className="sl-p" style={{ marginTop: 12 }}>{place.lines[0]}</p>}
      <p className="sl-p sl-muted" style={{ marginTop: 12 }}>By your score out of 100, against the other shops in Tarkett&apos;s programme that are live. No other shop sees your score or your place.</p>
    </section>
  );
}
