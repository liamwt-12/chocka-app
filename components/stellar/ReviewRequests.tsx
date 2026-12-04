'use client';
/**
 * The shop's own review requests (lib/review-requests-shop.ts). Upload a file or add
 * one customer, check the list, tick, send. The tick is never pre-ticked and is
 * cleared whenever the list changes. Laid out for a phone first: a full-width choice
 * of how to add customers, a real button for the file, a reason under any button that
 * cannot be pressed yet, and a clear confirmation once the emails have gone.
 */
import { useEffect, useRef, useState } from 'react';
import { StellarAppPage } from './Home';
import { Btn, Eyebrow, Notice, EndMark } from './ui';

type Mode = 'one' | 'file';
type Row = { row: number; email: string; firstName?: string | null; send: boolean; reason?: string };

export default function StellarReviewRequests() {
  const [mode, setMode] = useState<Mode>('one');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ sent: number; notSent: number; to: Row[] } | null>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState<{ sends: Array<{ sentAt: string; lines: string[] }>; note: string | null } | null>(null);
  useEffect(() => { fetch('/api/review-requests/history').then((r) => (r.ok ? r.json() : null)).then(setHistory).catch(() => {}); }, [done]);
  useEffect(() => { if (done) { sentRef.current?.focus(); sentRef.current?.scrollIntoView({ block: 'start' }); } }, [done]);

  const input = () => (mode === 'file' ? { csv } : { email, firstName });
  const changed = () => { setPreview(null); setTick(false); setDone(null); setError(''); };
  const post = async (body: any) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/review-requests/shop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Something went wrong. Nothing was sent.'); return null; }
      return d;
    } finally { setBusy(false); }
  };
  const check = async () => { const d = await post({ action: 'preview', ...input() }); if (d) { setPreview(d); setTick(false); } };
  const send = async () => {
    const willGet: Row[] = (preview?.rows || []).filter((r: Row) => r.send);
    const d = await post({ action: 'send', ...input(), ownCustomers: tick, confirmCount: preview?.willSend });
    if (d) { setDone({ sent: d.sent, notSent: d.notSent, to: willGet }); setPreview(null); setTick(false); setEmail(''); setFirstName(''); setCsv(''); setFileName(''); }
  };
  const readFile = (f: File | undefined) => { changed(); if (!f) return; setFileName(f.name); f.text().then(setCsv); };
  const lines = csv ? Math.max(0, csv.trim().split(/\r?\n/).length - 1) : 0;
  const startAgain = () => { setDone(null); setMode('one'); };

  if (done) {
    const names = done.to.map((r) => (r.firstName ? `${r.firstName} (${r.email})` : r.email));
    return (
      <StellarAppPage current="settings">
        <section className="sl-section">
          <Eyebrow>Reviews</Eyebrow>
          <div ref={sentRef} tabIndex={-1} role="status" className="sl-sent" style={{ marginTop: 16 }}>
            <p className="sl-sent-mark" aria-hidden="true">&#10003;</p>
            <h1 className="sl-h1">Sent</h1>
            <p className="sl-lead" style={{ marginTop: 8 }}>
              {done.sent === 0 ? 'No email was sent.' : `${done.sent} ${done.sent === 1 ? 'email has' : 'emails have'} gone to your ${done.sent === 1 ? 'customer' : 'customers'}.`}
            </p>
            {done.sent > 0 && names.length > 0 && (
              <ul className="sl-list" style={{ marginTop: 16 }}>{names.slice(0, 25).map((n) => <li key={n} className="sl-p" style={{ overflowWrap: 'anywhere' }}>{n}</li>)}</ul>
            )}
            {done.notSent > 0 && <p className="sl-p" style={{ marginTop: 12 }}>{done.notSent} could not be sent. Nothing else needs doing.</p>}
            <p className="sl-p sl-muted" style={{ marginTop: 16 }}>Each email comes from your shop, through Stellar Local. If a customer replies, the reply comes to you. Nobody is sent a reminder.</p>
            <div className="sl-row" style={{ marginTop: 24 }}>
              <Btn onClick={startAgain} blockPhone>Ask more customers</Btn>
              <a className="sl-link" href="/settings">Back to Settings</a>
            </div>
          </div>
        </section>
        <section className="sl-section"><EndMark /></section>
      </StellarAppPage>
    );
  }

  const checkBlocked = mode === 'one' ? !email.trim() : !csv;
  return (
    <StellarAppPage current="settings">
      <section className="sl-section">
        <Eyebrow>Reviews</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>Ask your customers for a review</h1>
        <p className="sl-lead" style={{ marginTop: 12 }}>We send each customer one email from your shop asking how their experience was, with a button to your Google listing. Replies come to you. Nobody is sent a reminder, and nobody is asked twice in a year.</p>
      </section>

      <section className="sl-section sl-stack">
        <div className="sl-seg" role="group" aria-label="How to add customers">
          <button type="button" aria-pressed={mode === 'one'} onClick={() => { setMode('one'); changed(); }}>One customer</button>
          <button type="button" aria-pressed={mode === 'file'} onClick={() => { setMode('file'); changed(); }}>A list from a file</button>
        </div>
        {mode === 'one' ? (
          <div className="sl-stack">
            <label className="sl-field"><span className="sl-label">First name (optional)</span><input className="sl-input" autoComplete="off" value={firstName} onChange={(e) => { setFirstName(e.target.value); changed(); }} /></label>
            <label className="sl-field"><span className="sl-label">Email address</span><input className="sl-input" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); changed(); }} /></label>
          </div>
        ) : (
          <div className="sl-stack">
            <p className="sl-p">A CSV file with a column called <strong>email</strong>, and optionally <strong>first_name</strong>. Up to 25 are sent at a time, and up to 50 a day.</p>
            <label className="sl-btn sl-btn--quiet sl-btn--block-phone sl-file">
              {fileName ? 'Choose a different file' : 'Choose a CSV file'}
              <input type="file" accept=".csv,text/csv" aria-label="Choose a CSV file" onChange={(e) => readFile(e.target.files?.[0])} />
            </label>
            {fileName && <p className="sl-p"><span className="sl-strong">{fileName}</span>{csv ? `, ${lines} ${lines === 1 ? 'line' : 'lines'}` : ''}</p>}
          </div>
        )}
        <div>
          <Btn onClick={check} disabled={busy || checkBlocked} blockPhone>{busy && !preview ? 'Checking…' : 'Check the list'}</Btn>
          {checkBlocked && <p className="sl-p sl-muted sl-why">{mode === 'one' ? 'Add an email address to check it.' : 'Choose a file to check it.'}</p>}
        </div>
        {error && <p role="alert" className="sl-error">Problem: {error}</p>}
      </section>

      {preview && (
        <section className="sl-section sl-stack" aria-labelledby="pv-h">
          <h2 id="pv-h" className="sl-h2">{preview.willSend === 0 ? 'Nobody on this list can be sent the email' : `${preview.willSend} ${preview.willSend === 1 ? 'customer' : 'customers'} will get the email`}</h2>
          <ul className="sl-list">
            {preview.rows.map((r: Row) => (
              <li key={r.row}>
                <span className="sl-strong" style={{ overflowWrap: 'anywhere' }}>{r.firstName ? `${r.firstName}, ` : ''}{r.email}</span><br />
                <span className={r.send ? 'sl-p' : 'sl-p sl-muted'}>{r.send ? 'Will get the email' : `Not sent: ${r.reason}`}</span>
              </li>
            ))}
          </ul>
          {preview.sample && (
            <details>
              <summary className="sl-link" style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>See the email</summary>
              <div className="sl-box" style={{ marginTop: 12 }}>
                <p className="sl-p"><span className="sl-strong">Subject:</span> {preview.sample.subject}</p>
                {preview.sample.html && (
                  // The email exactly as the customer gets it. Sandboxed: no scripts, nothing it can reach.
                  <iframe title="The email your customer gets" sandbox="" srcDoc={preview.sample.html} style={{ width: '100%', height: 720, border: '1px solid #D1D3D4', marginTop: 12, background: '#ffffff' }} />
                )}
                <details style={{ marginTop: 12 }}>
                  <summary className="sl-link" style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>The plain-text version</summary>
                  <pre className="sl-p" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit', margin: '12px 0 0' }}>{preview.sample.text}</pre>
                </details>
              </div>
            </details>
          )}
          {preview.willSend > 0 && (preview.canSend ? (
            <>
              <label className="sl-check" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 44 }}>
                <input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} style={{ width: 24, height: 24, marginTop: 2, flex: '0 0 auto' }} />
                <span className="sl-p">{preview.confirmation}</span>
              </label>
              <div>
                <Btn onClick={send} disabled={busy || !tick} blockPhone>{busy ? 'Sending…' : `Send ${preview.willSend} ${preview.willSend === 1 ? 'email' : 'emails'}`}</Btn>
                {!tick && !busy && <p className="sl-p sl-muted sl-why">Tick the box above to send.</p>}
              </div>
            </>
          ) : <Notice title="Not available yet"><p className="sl-p">Review requests cannot be sent just now. Nothing has been sent.</p></Notice>)}
        </section>
      )}

      {history && history.sends.length > 0 && (
        <section className="sl-section sl-stack" aria-labelledby="hist-h">
          <h2 id="hist-h" className="sl-h2">Your recent asks</h2>
          <ul className="sl-list">{history.sends.map((h) => <li key={h.sentAt}>{h.lines.map((l, i) => <p key={i} className={i ? 'sl-p sl-muted' : 'sl-p'} style={{ margin: i ? '4px 0 0' : 0 }}>{l}</p>)}</li>)}</ul>
          {history.note && <p className="sl-p sl-muted">{history.note}</p>}
        </section>
      )}

      <section className="sl-section">
        <p className="sl-p sl-muted">We keep no list of your customers. Each address is used to send its one email and then forgotten; we keep only a one-way code, so nobody is asked twice and anyone who unsubscribes is never emailed again. Tarkett never sees your customers or your list: only totals added up across at least three shops.</p>
        <EndMark />
      </section>
    </StellarAppPage>
  );
}
