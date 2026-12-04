'use client';
/**
 * The shop's own logo for the top of its review request emails (optional). Without
 * one, the email shows the shop's name. Upload, replace or remove; checked on the
 * server like a photo (lib/shop-logo.ts).
 */
import { useState } from 'react';

export function StellarLogoSetting({ initialUrl }: { initialUrl: string | null }) {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setNote('');
    const form = new FormData(); form.append('logo', f);
    try {
      const r = await fetch('/api/review-requests/logo', { method: 'POST', body: form });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setUrl(d.url); setNote('Saved. Your logo is now at the top of your review request emails.'); } else setNote(d.error || 'We could not save that logo. Please try again.');
    } catch { setNote('We could not save that logo. Please try again.'); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true); setNote('');
    const r = await fetch('/api/review-requests/logo', { method: 'DELETE' }).catch(() => null);
    if (r?.ok) { setUrl(null); setNote('Removed. Your emails show your shop\'s name instead.'); } else setNote('We could not remove it. Please try again.');
    setBusy(false);
  };
  return (
    <div className="sl-stack">
      <h3 className="sl-h3">Your logo on the email (optional)</h3>
      {url
        ? <div className="sl-box" style={{ display: 'inline-block', padding: 16 }}><img src={url} alt="Your logo" style={{ display: 'block', maxWidth: 240, maxHeight: 96, width: 'auto', height: 'auto' }} /></div>
        : <p className="sl-p sl-muted">No logo yet. Without one, your shop&apos;s name is shown at the top of the email.</p>}
      <div className="sl-row">
        <label className="sl-btn sl-btn--small sl-btn--quiet sl-file" aria-disabled={busy}>
          {busy ? 'Saving…' : url ? 'Replace the logo' : 'Add your logo'}
          <input type="file" accept="image/png,image/jpeg" aria-label={url ? 'Replace the logo' : 'Add your logo'} disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {url && <button type="button" className="sl-link" disabled={busy} onClick={remove}>Remove</button>}
      </div>
      <p className="sl-p sl-muted">PNG or JPEG, under 2 MB. A wide logo on a white or clear background looks best.</p>
      {note && <p role="status" className="sl-p">{note}</p>}
    </div>
  );
}
