'use client';
/**
 * The shop's own review requests (lib/review-requests-shop.ts). Upload a file or add
 * one customer, check the list, tick, send. The tick is never pre-ticked and is
 * cleared whenever the list changes.
 */
import { useState } from 'react';
import { StellarAppPage } from './Home';
import { Btn, Eyebrow, Notice, EndMark } from './ui';

type Mode = 'one' | 'file';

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
  const [done, setDone] = useState<{ sent: number; notSent: number } | null>(null);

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
    const d = await post({ action: 'send', ...input(), ownCustomers: tick, confirmCount: preview?.willSend });
    if (d) { setDone(d); setPreview(null); setTick(false); setEmail(''); setFirstName(''); setCsv(''); setFileName(''); }
  };
  const readFile = (f: File | undefined) => { changed(); if (!f) return; setFileName(f.name); f.text().then(setCsv); };

  return (
    <StellarAppPage current="settings">
      <section className="sl-section">
        <Eyebrow>Reviews</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>Ask your customers for a review</h1>
        <p className="sl-lead" style={{ marginTop: 12 }}>We send each customer one email from your shop asking how their experience was, with a button to your Google listing. Replies come to you. Nobody is sent a reminder, and nobody is asked twice in a year.</p>
      </section>

      <section className="sl-section sl-stack">
        <div className="sl-row" role="group" aria-label="How to add customers">
          <Btn small quiet={mode !== 'one'} pressed={mode === 'one'} onClick={() => { setMode('one'); changed(); }}>One customer</Btn>
          <Btn small quiet={mode !== 'file'} pressed={mode === 'file'} onClick={() => { setMode('file'); changed(); }}>A list from a file</Btn>
        </div>
        {mode === 'one' ? (
          <div className="sl-stack">
            <label className="sl-field"><span className="sl-label">First name (optional)</span><input className="sl-input" autoComplete="off" value={firstName} onChange={(e) => { setFirstName(e.target.value); changed(); }} /></label>
            <label className="sl-field"><span className="sl-label">Email address</span><input className="sl-input" type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); changed(); }} /></label>
          </div>
        ) : (
          <div className="sl-stack">
            <p className="sl-p">A CSV file with a column called <strong>email</strong>, and optionally <strong>first_name</strong>. Up to 25 are sent at a time, and up to 50 a day.</p>
            <label className="sl-field"><span className="sl-label">Choose the file</span><input className="sl-input" type="file" accept=".csv,text/csv" onChange={(e) => readFile(e.target.files?.[0])} /></label>
            {fileName && <p className="sl-p sl-muted">{fileName}</p>}
          </div>
        )}
        <div><Btn onClick={check} disabled={busy || (mode === 'one' ? !email.trim() : !csv)} blockPhone>Check the list</Btn></div>
        {error && <p role="alert" className="sl-error">Problem: {error}</p>}
        {done && <p role="status" className="sl-p sl-strong">Sent {done.sent} {done.sent === 1 ? 'email' : 'emails'}.{done.notSent ? ` ${done.notSent} could not be sent.` : ''}</p>}
      </section>

      {preview && (
        <section className="sl-section sl-stack" aria-labelledby="pv-h">
          <h2 id="pv-h" className="sl-h2">{preview.willSend === 0 ? 'Nobody on this list can be sent the email' : `${preview.willSend} ${preview.willSend === 1 ? 'customer' : 'customers'} will get the email`}</h2>
          <ul className="sl-list">
            {preview.rows.map((r: any) => (
              <li key={r.row}><span className="sl-strong">{r.firstName ? `${r.firstName}, ` : ''}{r.email}</span><br /><span className="sl-muted">{r.send ? 'Will be sent the email' : `Not sent: ${r.reason}`}</span></li>
            ))}
          </ul>
          {preview.sample && (
            <details>
              <summary className="sl-link" style={{ cursor: 'pointer' }}>See the email</summary>
              <div className="sl-box" style={{ marginTop: 12 }}>
                <p className="sl-p sl-strong">{preview.sample.subject}</p>
                <pre className="sl-p" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit', margin: '12px 0 0' }}>{preview.sample.text}</pre>
              </div>
            </details>
          )}
          {preview.willSend > 0 && (preview.canSend ? (
            <>
              <label className="sl-check" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 44 }}>
                <input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} style={{ width: 24, height: 24, marginTop: 2, flex: '0 0 auto' }} />
                <span className="sl-p">{preview.confirmation}</span>
              </label>
              <div><Btn onClick={send} disabled={busy || !tick} blockPhone>{busy ? 'Sending…' : `Send ${preview.willSend} ${preview.willSend === 1 ? 'email' : 'emails'}`}</Btn></div>
            </>
          ) : <Notice title="Not available yet"><p className="sl-p">Review requests cannot be sent just now. Nothing has been sent.</p></Notice>)}
        </section>
      )}

      <section className="sl-section">
        <p className="sl-p sl-muted">We keep no list of your customers. Each address is used to send its one email and then forgotten; we keep only a one-way code, so nobody is asked twice and anyone who unsubscribes is never emailed again. Tarkett never sees any of this.</p>
        <EndMark />
      </section>
    </StellarAppPage>
  );
}
