'use client';
/**
 * "View as shop" on /admin/pilot: what we hold about a shop's dashboard, to look at only
 * (lib/shop-view.ts). It takes the place of the list while it is open. The only button
 * goes back; there is nothing here to press, change or sign in with.
 */
import type { ShopView } from '@/lib/shop-view';
import { StellarHomeScore } from '@/components/stellar/HomeScore';
import { StellarFiguresTable } from '@/components/stellar/FiguresTable';

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : '');
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
/** What is happening, never just the switches: a switch that is on does nothing while everything is held. */
export function workingWords(w: ShopView['working']): string {
  const chosen = [w.posts && 'posts', w.replies && 'replies'].filter(Boolean).join(' and ');
  if (!chosen) return `${w.label}. Posts and replies are both off.${w.stopped ? ` Also, ${w.stopped}.` : ''}`;
  if (w.stopped) return `${w.label}. Nothing is going out at the moment: ${w.stopped}. The shop has chosen ${chosen}, which will start again when that is sorted out.`;
  return `${w.label}. Posts: ${w.posts ? 'on' : 'off'}. Replies: ${w.replies ? 'on' : 'off'}.`;
}

export default function ShopViewPage({ view: v, onBack }: { view: ShopView; onBack: () => void }) {
  const f = v.last28;
  return (
    <main style={{ background: '#fff', color: '#000', minHeight: '100vh', padding: '0 20px 48px' }}>
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <div role="note" style={{ position: 'sticky', top: 0, background: '#000', color: '#fff', padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Read only. You are not signed in as the shop.</strong>
          <button type="button" onClick={onBack} style={{ background: '#fff', color: '#000', border: 0, minHeight: 44, padding: '0 16px', fontWeight: 700, cursor: 'pointer' }}>Back to the list</button>
        </div>

        <section className="sl-section">
          <h1 className="sl-h1">{v.shop.name}</h1>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{[v.shop.city, v.shop.connected ? 'Connected to Google' : 'Not connected to Google', v.shop.joinedOn && `joined ${day(v.shop.joinedOn)}`].filter(Boolean).join(', ')}</p>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>What we last stored, not Google live, so it can differ a little from what the shop sees. The owner&apos;s name and contact details, reviewers&apos; names, and the words of reviews and replies are left out. Posts are shown as written.</p>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>This opening has been recorded. {v.opened.count} on record for this shop, newest first: {v.opened.recent.map(time).join('; ')}. One that failed to load still counts.</p>
        </section>

        <StellarHomeScore live={v.score.now === null ? null : { now: v.score.now, start: v.score.start }} />
        {v.score.checks.length > 0 && (
          <section className="sl-section">
            <h2 className="sl-h2">The {v.score.checks.length} checks</h2>
            <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Measured {day(v.score.measuredAt)}.</p>
            <div className="sl-table-wrap"><table className="sl-table sl-num">
              <thead><tr><th scope="col">Check</th><th scope="col">Score</th><th scope="col">Found</th></tr></thead>
              <tbody>{v.score.checks.map((c) => <tr key={c.key}><th scope="row">{c.label}</th><td>{c.score} of {c.max}</td><td>{c.detail}</td></tr>)}</tbody>
            </table></div>
          </section>
        )}

        <section className="sl-section">
          <h2 className="sl-h2">Google figures</h2>
          {f
            ? <p className="sl-p" style={{ marginTop: 8 }}>{day(f.from)} to {day(f.to)}: seen {f.views.toLocaleString('en-GB')} times, {f.calls} calls, {f.directions} asked for directions, {f.websiteClicks} website clicks.{f.missing > 0 ? ` ${f.missing} of these 28 days ${f.missing === 1 ? 'is' : 'are'} missing, so the real totals may be higher.` : ''}</p>
            : <p className="sl-p" style={{ marginTop: 8 }}>No figures stored for the last four weeks.</p>}
          {v.months.length > 0 && <StellarFiguresTable months={v.months} />}
        </section>

        <section className="sl-section">
          <h2 className="sl-h2">What is switched on</h2>
          <p className="sl-p" style={{ marginTop: 8 }}>{workingWords(v.working)}</p>
        </section>

        <section className="sl-section">
          <h2 className="sl-h2">Posts</h2>
          {v.posts.length === 0 ? <p className="sl-p" style={{ marginTop: 8 }}>None yet.</p>
            : <ul className="sl-list">{v.posts.map((p, i) => <li key={i}><p className="sl-p"><span className="sl-strong">{p.state}</span> <span className="sl-muted">{day(p.when)}</span></p><p className="sl-p">{p.content}</p></li>)}</ul>}
        </section>

        <section className="sl-section">
          <h2 className="sl-h2">Changes we have made</h2>
          {v.changes.length === 0 ? <p className="sl-p" style={{ marginTop: 8 }}>None yet.</p>
            : <ul className="sl-list">{v.changes.map((c, i) => <li key={i}><span className="sl-strong">{c.what}</span> <span className="sl-muted">{day(c.when)}{c.undone ? ', undone' : ''}</span></li>)}</ul>}
        </section>
      </div>
    </main>
  );
}
