'use client';
/**
 * Onboarding, Stellar's presentation of each phase. app/onboarding/page.tsx keeps every
 * request, every decision and the order of the phases; these only draw them.
 */
import type { ReactNode } from 'react';
import VoiceFields, { type VoiceDraft } from '@/components/VoiceFields';
import { Page, Header, Btn, Notice, BigScore, Floor, Eyebrow } from './ui';

export function OnboardShell({ children }: { children: ReactNode }) {
  return <Page header={<Header />} narrow>{children}</Page>;
}

export interface ListingRow { accountName: string; locationName: string; title?: string; address?: string; accountDisplay?: string; accountType?: string; matchesExpected?: boolean; waitingOnGoogle?: boolean }

export function StellarSelect({ listings, error, help, expected, selecting, canStartAgain, returnTo, onRetry, onSelect }: {
  listings: ListingRow[] | null; error: string; help: { title: string; message: string; nextStep: string } | null; expected: { name: string; town: string | null } | null;
  selecting: string; canStartAgain: boolean; returnTo: string; onRetry: () => void; onSelect: (a: string, l: string) => void;
}) {
  const startAgain = (label: string) => canStartAgain && returnTo !== 'settings'
    ? <form action="/api/connection/reset" method="post" style={{ marginTop: 16 }}><button type="submit" className="sl-link">{label}</button></form> : null;
  return (
    <OnboardShell>
      <section className="sl-section">
        <h1 className="sl-h1">Which listing is yours?</h1>
        <p className="sl-lead" style={{ marginTop: 12 }}>You look after more than one Google listing. Choose the one to set up.</p>
      </section>
      <section className="sl-section">
        {listings === null ? <p className="sl-p sl-muted" aria-live="polite">Loading your listings…</p>
          : error ? <div className="sl-stack"><p className="sl-p">{error}</p><Btn onClick={onRetry}>Try again</Btn></div>
          : listings.length === 0 ? <div><p className="sl-p">We could not find a Google listing you look after.</p>{startAgain('Try a different Google account')}</div>
          : (
            <>
              {help && (
                <div style={{ marginBottom: 24 }}>
                  <Notice title={help.title}>
                    <p className="sl-p">{expected ? `We were expecting ${expected.name}${expected.town ? `, ${expected.town}` : ''}. ` : ''}{help.message}</p>
                    <p className="sl-p" style={{ marginTop: 6 }}>{help.nextStep}</p>
                  </Notice>
                </div>
              )}
              <ul className="sl-list">
                {listings.map((l) => (
                  <li key={l.locationName}>
                    <button type="button" onClick={() => onSelect(l.accountName, l.locationName)} disabled={!!selecting}
                      style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 0, padding: '8px 0', cursor: selecting ? 'default' : 'pointer', opacity: selecting && selecting !== l.locationName ? 0.5 : 1, fontFamily: 'inherit', color: 'inherit', minHeight: 44 }}>
                      <span className="sl-h3" style={{ display: 'block' }}>{l.title || 'Untitled listing'}</span>
                      {l.address && <span className="sl-p sl-muted" style={{ display: 'block' }}>{l.address}</span>}
                      <span className="sl-p sl-muted" style={{ display: 'block' }}>{l.accountDisplay || (l.accountType === 'PERSONAL' ? 'Personal account' : 'Google account')}</span>
                      {l.matchesExpected && <span className="sl-p sl-strong" style={{ display: 'block', marginTop: 6 }}>This looks like your shop</span>}
                      {l.waitingOnGoogle && <span className="sl-p" style={{ display: 'block', marginTop: 6 }}>Google has not finished checking this listing yet</span>}
                      {selecting === l.locationName && <span className="sl-p sl-strong" style={{ display: 'block', marginTop: 6 }}>Setting up…</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {startAgain('None of these is my shop: use a different Google account')}
            </>
          )}
      </section>
    </OnboardShell>
  );
}

export function StellarAnalysing({ steps, index, done, stillWorking }: { steps: string[]; index: number; done: Set<number>; stillWorking: boolean }) {
  return (
    <OnboardShell>
      <section className="sl-section">
        <h1 className="sl-h1">Reading your Google listing</h1>
        <p className="sl-lead" style={{ marginTop: 12 }}>This takes about 15 seconds. Nothing is changed.</p>
        <ul className="sl-list" style={{ marginTop: 28 }} aria-live="polite">
          {steps.map((t, i) => (
            <li key={t} className="sl-row" style={{ justifyContent: 'space-between', opacity: i <= index ? 1 : 0.45 }}>
              <span className={i === index && !done.has(i) ? 'sl-strong' : undefined}>{t}</span>
              <span className="sl-muted">{done.has(i) ? 'Done' : i === index ? 'Now' : ''}</span>
            </li>
          ))}
        </ul>
        {stillWorking && <p className="sl-p sl-muted" style={{ marginTop: 16 }}>Still working. Your listing has a lot to read.</p>}
      </section>
    </OnboardShell>
  );
}

export function StellarAuditError({ heading, subtitle, detail, actions }: { heading: string; subtitle: string; detail: string; actions: Array<{ label: string; onClick: () => void; quiet?: boolean }> }) {
  return (
    <OnboardShell>
      <section className="sl-section sl-stack-lg">
        <h1 className="sl-h1">{heading.replace(/\n/g, ' ')}</h1>
        <p className="sl-lead">{subtitle}</p>
        <p className="sl-p">{detail}</p>
        <div className="sl-row">
          {actions.map((a) => a.quiet
            ? <button key={a.label} type="button" className="sl-link" onClick={a.onClick}>{a.label}</button>
            : <Btn key={a.label} onClick={a.onClick}>{a.label}</Btn>)}
        </div>
      </section>
    </OnboardShell>
  );
}

const STATUS_WORD: Record<string, string> = { green: 'Good', amber: 'Could be better', red: 'Missing' };

export function StellarScore({ audit, onContinue }: { audit: { score: number; band: string; fixes: unknown[]; items: Array<{ key: string; label: string; status: string; detail: string }> }; onContinue: () => void }) {
  return (
    <OnboardShell>
      <section className="sl-section">
        <Eyebrow>Your listing on Google, scored just now</Eyebrow>
        <BigScore n={audit.score} />
        <Floor now={audit.score} start={null} />
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>This is the score we measure each month from now on. It counts {audit.items.length} things customers see on your listing.</p>
      </section>
      <section className="sl-section">
        <h2 className="sl-h2">What it counts</h2>
        <ul className="sl-list" style={{ marginTop: 16 }}>
          {audit.items.map((it) => (
            <li key={it.key} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'baseline' }}>
              <span><span className="sl-strong">{it.label}</span><br /><span className="sl-muted">{it.detail}</span></span>
              <span className={it.status === 'green' ? 'sl-muted' : 'sl-strong'}>{STATUS_WORD[it.status] ?? ''}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="sl-section sl-stack">
        <Btn onClick={onContinue} blockPhone>{audit.fixes.length > 0 ? 'See what we could improve' : 'Continue'}</Btn>
        <p className="sl-p sl-muted">Nothing has been changed on your listing.</p>
      </section>
    </OnboardShell>
  );
}

const inputStyle = { border: '1px solid #000', borderRadius: 0, padding: '12px 14px', fontSize: 18, minHeight: 52, fontFamily: 'inherit', background: '#fff', color: '#000', lineHeight: 1.4 };
const labelStyle = { display: 'block', fontWeight: 700, fontSize: 17, marginBottom: 8 };
const hintStyle = { fontSize: 16, color: '#333333', marginTop: 6 };

export function StellarVoiceFields({ value, onChange, disabled }: { value: VoiceDraft; onChange: (d: VoiceDraft) => void; disabled?: boolean }) {
  return <VoiceFields variant="stellar" value={value} onChange={onChange} disabled={disabled} accent="#000" inputStyle={inputStyle} labelStyle={labelStyle} hintStyle={hintStyle} />;
}

export function StellarVoice({ draft, onChange, saving, error, onContinue, onSkip }: { draft: VoiceDraft; onChange: (d: VoiceDraft) => void; saving: boolean; error: string; onContinue: () => void; onSkip: () => void }) {
  return (
    <OnboardShell>
      <section className="sl-section">
        <Eyebrow>Tell us about your shop</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>Make it sound like you</h1>
        <p className="sl-lead" style={{ marginTop: 12 }}>A few quick questions so your posts and review replies sound like your shop. All optional, and you can skip this.</p>
      </section>
      <section className="sl-section">
        <StellarVoiceFields value={draft} onChange={onChange} disabled={saving} />
        {error && <p role="alert" className="sl-error">Problem: {error}</p>}
      </section>
      <section className="sl-section sl-row">
        <Btn onClick={onContinue} disabled={saving} blockPhone>{saving ? 'Saving…' : 'Continue'}</Btn>
        <button type="button" className="sl-link" onClick={onSkip} disabled={saving}>Skip for now</button>
      </section>
    </OnboardShell>
  );
}
