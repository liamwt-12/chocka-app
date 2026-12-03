/**
 * "This week for you" on a Stellar shop's Home (THIS_WEEK_CARD, off). No hooks.
 * Shows only what lib/this-week.ts read from the records; nothing when there is no card.
 */
import { Eyebrow } from './ui';
import type { WeekCard } from '@/lib/this-week';

export function StellarThisWeek({ week }: { week: WeekCard | null | undefined }) {
  if (!week) return null;
  return (
    <section className="sl-section" aria-labelledby="week-h">
      <Eyebrow as="h2"><span id="week-h">This week for you</span></Eyebrow>
      {week.quiet
        ? <p className="sl-p" style={{ marginTop: 12 }}>{week.lines[0]}</p>
        : <ul className="sl-list" style={{ marginTop: 8 }}>{week.lines.map((l) => <li key={l} className="sl-p">{l}</li>)}</ul>}
      <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The last seven days, from the record of everything we did on your listing.</p>
    </section>
  );
}
