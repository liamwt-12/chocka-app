'use client';
/**
 * The monthly report on the web (Stellar only). Reads /api/report; writes nothing.
 * The score is the connected score (floor of tiles); the June public-data score never appears here.
 */
import { useEffect, useState } from 'react';
import { useTenant } from '@/lib/tenant-context';
import { StellarAppPage } from './Home';
import { Btn, Eyebrow, BigScore, Floor, EndMark } from './ui';

const fmt = (n: number) => n.toLocaleString('en-GB');

export function StellarReport() {
  const t = useTenant();
  const [d, setD] = useState<any>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'failed' | 'missing'>('loading');

  useEffect(() => {
    const month = new URLSearchParams(window.location.search).get('month');
    fetch(`/api/report${month ? `?month=${encodeURIComponent(month)}` : ''}`).then(async (r) => {
      if (r.status === 401) { window.location.replace('/login'); return; }
      if (r.status === 404) { setState('missing'); return; }
      if (!r.ok) { setState('failed'); return; }
      setD(await r.json()); setState('ok');
    }).catch(() => setState('failed'));
  }, []);

  if (state === 'loading') return <StellarAppPage current="report"><section className="sl-section"><p className="sl-p sl-muted" aria-live="polite">One moment…</p></section></StellarAppPage>;
  if (state === 'failed' || state === 'missing') {
    return (
      <StellarAppPage current="report">
        <section className="sl-section sl-stack-lg">
          <h1 className="sl-h1">{state === 'missing' ? 'There is no report for that month' : 'We could not load your report'}</h1>
          <p className="sl-lead">{state === 'missing' ? 'Reports start from the month you connected, and each one appears once the month is over.' : 'Nothing is wrong with your listing. Please try again in a minute.'}</p>
          <Btn href="/report" blockPhone>See your latest report</Btn>
        </section>
      </StellarAppPage>
    );
  }

  const r = d.report;
  if (!r) {
    return (
      <StellarAppPage current="report">
        <section className="sl-section sl-stack-lg">
          <Eyebrow>Monthly report{d.shop?.name ? ` for ${d.shop.name}` : ''}</Eyebrow>
          <h1 className="sl-h1">Your first report is on its way</h1>
          <p className="sl-lead">{d.firstReport ? `It comes by email on ${d.firstReport}, and appears here at the same time.` : 'It comes by email at the start of next month, and appears here at the same time.'}</p>
          <Btn href="/dashboard" quiet blockPhone>Back to home</Btn>
          <EndMark />
        </section>
      </StellarAppPage>
    );
  }

  const others = (d.months as Array<{ key: string; name: string }>).filter((m) => m.key !== r.month);
  const prev = r.previous;
  return (
    <StellarAppPage current="report">
      <div className="sl-split sl-split--rev">
        <section className="sl-section">
          <Eyebrow>Monthly report for {d.shop?.name}</Eyebrow>
          <h1 className="sl-display">{r.monthName}</h1>
          {others.length > 0 && (
            <nav aria-label="Other months" style={{ marginTop: 16 }}>
              <span className="sl-p sl-muted">Other months: </span>
              {others.slice(0, 6).map((m, i) => <span key={m.key}>{i ? ', ' : ''}<a className="sl-inline-link" href={`/report?month=${m.key}`}>{m.name}</a></span>)}
            </nav>
          )}
        </section>
        <section className="sl-section">
          <p className="sl-lead">{r.summary}</p>
        </section>
      </div>

      <div className="sl-split sl-split--rev">
        <section className="sl-section" aria-labelledby="score-h">
          <Eyebrow as="h2"><span id="score-h">Your listing now</span></Eyebrow>
          {d.score ? (
            <>
              <BigScore n={d.score.now} size="md" />
              <Floor now={d.score.now} start={d.score.start} />
              <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Our latest measurement of your listing, out of 100.</p>
            </>
          ) : <p className="sl-p" style={{ marginTop: 12 }}>We have not measured your listing yet.</p>}
        </section>

        <section className="sl-section" aria-labelledby="figs-h">
          <h2 id="figs-h" className="sl-h2">How people found you on Google</h2>
          {r.figures ? (
            <>
              <dl className="sl-cols3" style={{ marginTop: 24 }}>
                {([['Seen on Google', 'views'], ['Calls from your listing', 'calls'], ['Asked for directions', 'directions']] as const).map(([label, k]) => (
                  <div key={k} style={{ borderTop: '1px solid #D1D3D4', paddingTop: 16 }}>
                    <dt className="sl-strong">{label}</dt>
                    <dd className="sl-num" style={{ fontSize: 'clamp(44px, 5vw, 64px)', fontWeight: 300, lineHeight: 1.1, margin: '6px 0' }}>{fmt(r.figures[k])}</dd>
                    {prev && <dd className="sl-p sl-muted" style={{ margin: 0 }}>{fmt(prev.figures[k])} in {prev.monthName.split(' ')[0]}</dd>}
                  </div>
                ))}
              </dl>
              <p className="sl-p sl-muted" style={{ marginTop: 20 }}>These are Google&apos;s own figures for your listing. They go up and down for many reasons.</p>
            </>
          ) : <p className="sl-p" style={{ marginTop: 12 }}>Google has not given us a full month of figures for {r.monthName} yet.</p>}
        </section>
      </div>

      <section className="sl-section" aria-labelledby="did-h">
        <h2 id="did-h" className="sl-h2">What we did</h2>
        <dl className="sl-cols3" style={{ marginTop: 24 }}>
          <div><dd className="sl-num" style={{ fontSize: 'clamp(44px, 5vw, 64px)', fontWeight: 300, lineHeight: 1, margin: 0 }}>{fmt(r.posts)}</dd><dt className="sl-p">post{r.posts === 1 ? '' : 's'} on your listing</dt></div>
          <div><dd className="sl-num" style={{ fontSize: 'clamp(44px, 5vw, 64px)', fontWeight: 300, lineHeight: 1, margin: 0 }}>{fmt(r.replies)}</dd><dt className="sl-p">repl{r.replies === 1 ? 'y' : 'ies'} to reviews</dt></div>
        </dl>
        {(r.did.length > 0 || r.changed.length > 0) && (
          <div className="sl-stack" style={{ marginTop: 32 }}>
            {r.did.length > 0 && <ul className="sl-list">{r.did.map((x: string) => <li key={x}>{x}</li>)}</ul>}
            {r.changed.length > 0 && <><h3 className="sl-h3" style={{ marginTop: 16 }}>{r.comparedWith ? 'What changed' : 'Your figures this month'}</h3><ul className="sl-list">{r.changed.map((x: string) => <li key={x}>{x}</li>)}</ul></>}
          </div>
        )}
        <p style={{ marginTop: 24 }}><a className="sl-link" href="/dashboard#changes">See or undo any change</a></p>
      </section>

      <section className="sl-section sl-stack">
        <p className="sl-p sl-muted">This report comes by email on the 1st of each month. Questions? Write to <a className="sl-inline-link" href={`mailto:${t.supportEmail}`}>{t.supportEmail}</a>.</p>
        <EndMark />
      </section>
    </StellarAppPage>
  );
}
