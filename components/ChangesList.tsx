'use client';

/**
 * "What we have changed on your listing": every change, what it was, what it
 * became, and an Undo. For the shop, in Settings. See app/api/changes/route.ts.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useTenant } from '@/lib/tenant-context';

interface Change { id: string; when: string; what: string; before: string; after: string; source: string; undone: boolean; canUndo: boolean; whyNot: string | null }
const sans = "'DM Sans',sans-serif";

export default function ChangesList({ cardStyle, labelStyle, supportEmail, limit }: { cardStyle: CSSProperties; labelStyle: CSSProperties; supportEmail: string; /** Stellar's home page shows the newest few, with a button for the rest. */ limit?: number }) {
  const [list, setList] = useState<Change[] | null>(null);
  const [busy, setBusy] = useState('');
  const [asking, setAsking] = useState('');
  const [note, setNote] = useState<Record<string, { ok: boolean; text: string }>>({});
  const stellar = useTenant().slug === 'stellar';
  const [all, setAll] = useState(false);
  const load = () => fetch('/api/changes').then((r) => r.json()).then((d) => setList(d.changes || [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);

  async function undo(c: Change) {
    setBusy(c.id); setAsking('');
    try {
      const res = await fetch('/api/changes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changeId: c.id }) });
      const d = await res.json().catch(() => ({}));
      setNote((n) => ({ ...n, [c.id]: d.undo ? { ok: d.undo.ok, text: d.undo.message } : { ok: false, text: d.error || 'We could not do that. Please try again.' } }));
      if (d.undo?.ok) await load();
    } catch { setNote((n) => ({ ...n, [c.id]: { ok: false, text: 'We could not reach our server. Please try again.' } })); }
    setBusy('');
  }

  const shown = (list || []).filter((c) => c.source !== 'revert');
  if (stellar) {
    const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const visible = limit && !all ? shown.slice(0, limit) : shown;
    const askUs = (c: Change, label: string) => <a className="sl-inline-link" href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Please put back: ${c.what}`)}`}>{label}</a>;
    return (
      <section id="changes" aria-labelledby="changes-h">
        <h2 id="changes-h" className="sl-h2">Everything we have changed</h2>
        {list === null ? <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Loading…</p> : shown.length === 0 ? (
          <p className="sl-p" style={{ marginTop: 12 }}>Nothing yet. We have not changed anything on your Google listing.</p>
        ) : (
          <>
            <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Newest first. You can undo any of them yourself.</p>
            <ol className="sl-log">
              {visible.map((c) => (
                <li key={c.id}>
                  <p className="sl-log-when">{day(c.when)}</p>
                  <div className="sl-stack" style={{ minWidth: 0 }}>
                    <p className="sl-log-what">{c.what}</p>
                    <p className="sl-log-detail"><span className="sl-strong">Before:</span> {c.before}</p>
                    <p className="sl-log-detail"><span className="sl-strong">Now:</span> {c.undone ? 'undone' : c.after}</p>
                  </div>
                  <div className="sl-log-act">
                    {c.undone ? <span className="sl-muted">Undone</span> : c.canUndo ? (
                      asking === c.id ? null : <button type="button" className="sl-btn sl-btn--quiet sl-btn--small" onClick={() => setAsking(c.id)}>Undo this</button>
                    ) : <p className="sl-p sl-muted">{c.whyNot} {askUs(c, 'Ask us to look at it')}.</p>}
                  </div>
                  {!c.undone && c.canUndo && asking === c.id && (
                    <div className="sl-log-confirm sl-invert sl-on-dark sl-stack">
                      <p className="sl-p">Undo this change? We send the earlier version back to Google, then check it.</p>
                      <div className="sl-row">
                        <button type="button" className="sl-btn sl-btn--small" disabled={busy === c.id} onClick={() => undo(c)}>{busy === c.id ? 'Undoing…' : 'Yes, undo it'}</button>
                        <button type="button" className="sl-link" disabled={busy === c.id} onClick={() => setAsking('')}>No, keep it</button>
                      </div>
                    </div>
                  )}
                  {note[c.id] && <p role="status" className={note[c.id].ok ? 'sl-p sl-strong sl-log-confirm' : 'sl-error sl-log-confirm'}>{note[c.id].ok ? '' : 'Problem: '}{note[c.id].text}{!note[c.id].ok && <> {askUs(c, 'Ask us to do it')}.</>}</p>}
                </li>
              ))}
            </ol>
            {limit && shown.length > limit && <p style={{ marginTop: 16 }}><button type="button" className="sl-link" onClick={() => setAll(!all)}>{all ? 'Show the latest only' : `Show all ${shown.length} changes`}</button></p>}
          </>
        )}
      </section>
    );
  }
  return (
    <div style={cardStyle} id="changes">
      <div style={labelStyle}>What we have changed on your listing</div>
      {list === null ? <p style={{ fontSize: 14, color: '#8A8A8A', fontFamily: sans, margin: 0 }}>Loading…</p> : shown.length === 0 ? (
        <p style={{ fontSize: 14, color: '#555', fontFamily: sans, margin: 0 }}>Nothing. We have not changed anything on your Google listing.</p>
      ) : (
        <>
          <p style={{ fontSize: 14, color: '#555', fontFamily: sans, margin: '0 0 8px', lineHeight: 1.5 }}>Every change, newest first. You can put any of them back yourself.</p>
          {shown.map((c) => (
            <div key={c.id} style={{ borderTop: '1px solid rgba(0,0,0,0.09)', padding: '12px 0', fontFamily: sans }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 15, color: '#1A1A1A' }}>{c.what}</strong>
                <span style={{ fontSize: 13, color: '#8A8A8A' }}>{new Date(c.when).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              </div>
              <div style={{ fontSize: 14, color: '#555', marginTop: 4 }}><span style={{ color: '#8A8A8A' }}>Before:</span> {c.before}</div>
              <div style={{ fontSize: 14, color: '#555', marginTop: 2 }}><span style={{ color: '#8A8A8A' }}>Now:</span> {c.undone ? <em>put back</em> : c.after}</div>
              {c.undone ? null : c.canUndo ? (
                asking === c.id ? (
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: 14, color: '#1A1A1A' }}>Put this back to how it was?</span>
                    <button disabled={busy === c.id} onClick={() => undo(c)} style={{ fontFamily: sans, fontSize: 14, fontWeight: 600, border: 'none', borderRadius: 8, padding: '9px 14px', background: '#1A1A1A', color: '#fff', cursor: 'pointer' }}>{busy === c.id ? 'Putting it back…' : 'Yes, put it back'}</button>
                    <button disabled={busy === c.id} onClick={() => setAsking('')} style={{ fontFamily: sans, fontSize: 14, border: 'none', background: 'none', color: '#555', textDecoration: 'underline', cursor: 'pointer' }}>No, leave it</button>
                  </div>
                ) : <button onClick={() => setAsking(c.id)} style={{ marginTop: 8, fontFamily: sans, fontSize: 14, fontWeight: 600, border: '1px solid rgba(0,0,0,0.15)', borderRadius: 8, padding: '8px 14px', background: '#fff', color: '#1A1A1A', cursor: 'pointer' }}>Undo this</button>
              ) : <div style={{ fontSize: 13, color: '#8A8A8A', marginTop: 6 }}>{c.whyNot} <a href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Please put back: ${c.what}`)}`} style={{ color: '#555' }}>Ask us to look at it</a>.</div>}
              {note[c.id] && <p role="status" style={{ fontSize: 14, margin: '8px 0 0', color: note[c.id].ok ? '#2D7A4F' : '#D93025' }}>{note[c.id].text}{!note[c.id].ok && <> <a href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Please put back: ${c.what}`)}`} style={{ color: '#555' }}>Ask us to do it</a>.</>}</p>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
