'use client';
/**
 * The terms tick on the "you're connected" page (Stellar, TERMS_ACCEPTANCE=on only).
 * Until it is ticked, what follows it is not shown. Ticking records the time and the
 * wording version (POST /api/terms). With the setting off, it renders its children.
 * With `heading` and no children it is the box at the top of Home, for a shop that
 * connected before the terms were asked for: it goes once ticked and hides nothing.
 */
import { useEffect, useState, type ReactNode } from 'react';

export interface Status { required: boolean; accepted?: boolean; version?: string; label?: string; disclaimer?: string }

export function useTermsStatus() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => { fetch('/api/terms').then((r) => (r.ok ? r.json() : { required: false })).then(setS).catch(() => setS({ required: false })); }, []);
  return [s, setS] as const;
}

export function TermsGate({ children, heading = 'Before we start' }: { children?: ReactNode; heading?: string }) {
  const [s, setS] = useTermsStatus();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const accept = async () => {
    if (!s) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/terms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: s.version }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || 'We could not record that. Please try again.'); return; }
      setS({ ...s, accepted: true });
    } catch { setErr('We could not reach our server. Please try again.'); } finally { setBusy(false); }
  };
  return <TermsView s={s} busy={busy} err={err} heading={heading} accept={accept}>{children}</TermsView>;
}

/** What is drawn for each answer from /api/terms. Nothing until it has answered. */
export function TermsView({ s, busy, err, heading, accept, children }: { s: Status | null; busy: boolean; err: string; heading: string; accept: () => void; children?: ReactNode }) {
  if (!s) return null;
  if (!s.required || s.accepted) return <>{children}</>;
  return (
    <section className="sl-section sl-stack" aria-labelledby="terms-h">
      <h2 id="terms-h" className="sl-h2">{heading}</h2>
      <p className="sl-p">Please read the <a className="sl-inline-link" href="/terms" target="_blank" rel="noopener">terms</a> and the <a className="sl-inline-link" href="/privacy" target="_blank" rel="noopener">privacy notice</a>, including what Tarkett receives.</p>
      <label className="sl-check">
        <input type="checkbox" checked={false} disabled={busy} onChange={(e) => { if (e.target.checked) accept(); }} />
        <span className="sl-strong">{s.label}</span>
      </label>
      <p className="sl-p sl-muted sl-small">{s.disclaimer}</p>
      {err && <p role="alert" className="sl-error">Problem: {err}</p>}
    </section>
  );
}
