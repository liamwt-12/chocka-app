'use client';
/**
 * "You're connected", Stellar's presentation. app/connected/page.tsx keeps the data,
 * the saving and the "this is not my shop" form; this only draws them.
 */
import AutomationChoice from '@/components/AutomationChoice';
import { TermsGate } from './TermsGate';
import { Page, Header, Footer, Btn, Eyebrow, Notice, RoundIcon, EndMark } from './ui';

type Field = 'auto_post_enabled' | 'auto_reply_enabled';

const footer = <Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />;

export function StellarConnectedShell({ children }: { children: React.ReactNode }) {
  return <Page header={<Header />} footer={footer} narrow><section className="sl-section">{children}</section></Page>;
}

/** The two switches, used while Hands-off is unavailable or once Ask me first is chosen. Say On or Off in words. */
export function StellarSwitches({ posts, replies, saving, saveErr, choose }: { posts: boolean; replies: boolean; saving: string; saveErr: string; choose: (f: Field, v: boolean) => void }) {
  const rows: Array<{ field: Field; on: boolean; title: string; desc: string }> = [
    { field: 'auto_post_enabled', on: posts, title: 'Write a short post each week', desc: 'You approve your first three before they go up. After that we send you each one first and you can stop it.' },
    { field: 'auto_reply_enabled', on: replies, title: 'Reply to good reviews', desc: 'We reply to 4 and 5 star reviews. Anything lower always comes to you first.' },
  ];
  return (
    <section className="sl-section" aria-labelledby="keep-up">
      <h2 id="keep-up" className="sl-h2">Want us to keep it up to date?</h2>
      <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Both are off. Turn on what you want. You can change either at any time in Settings.</p>
      <div style={{ marginTop: 16 }}>
        {rows.map((o) => (
          <div key={o.field} className="sl-toggle">
            <div><p className="sl-p sl-strong">{o.title}</p><p className="sl-p sl-muted">{o.desc}</p></div>
            <button type="button" role="switch" aria-checked={o.on} aria-label={`${o.title}: ${o.on ? 'on' : 'off'}`} disabled={saving === o.field}
              className={`sl-btn sl-btn--small sl-toggle-btn${o.on ? '' : ' sl-btn--quiet'}`} onClick={() => choose(o.field, !o.on)}>{o.on ? 'On' : 'Off'}</button>
          </div>
        ))}
      </div>
      {saveErr && <p role="alert" className="sl-error">Problem: {saveErr}</p>}
    </section>
  );
}

export function StellarConnected({ shop, note, canStartAgain, onStartAgain, switches, supportEmail }: {
  shop: { name: string; address?: string | null };
  note: { title: string; message: string; nextStep: string } | null;
  canStartAgain: boolean;
  onStartAgain: (e: React.FormEvent<HTMLFormElement>) => void;
  switches: React.ReactNode;
  supportEmail: string;
}) {
  return (
    <Page header={<Header />} footer={footer}>
      <div className="sl-narrow" style={{ padding: 0 }}>
        <section className="sl-section">
          <p className="sl-status"><RoundIcon star /> <span className="sl-eyebrow">You&apos;re connected</span></p>
          <h1 className="sl-display">{shop.name}</h1>
          {shop.address ? <p className="sl-p sl-muted" style={{ marginTop: 10 }}>{shop.address}</p> : null}
          <p className="sl-lead" style={{ marginTop: 24 }}>That is all we needed. <strong style={{ fontWeight: 700 }}>Nothing has been changed on your Google listing.</strong></p>
          {canStartAgain && (
            <form action="/api/connection/reset" method="post" onSubmit={onStartAgain} style={{ marginTop: 8 }}>
              <button type="submit" className="sl-link">This is not my shop</button>
            </form>
          )}
        </section>

        {note && <div style={{ marginBottom: 24 }}><Notice title={note.title}><p className="sl-p">{note.message}</p><p className="sl-p" style={{ marginTop: 6 }}>{note.nextStep}</p></Notice></div>}

        <TermsGate>
        <section className="sl-section sl-stack">
          <h2 className="sl-h2">See what we could improve</h2>
          <p className="sl-p sl-muted">We look at your listing and suggest changes: your description, services, opening hours, replies to reviews. You read each one and tick what you want. Takes about two minutes.</p>
          <Btn href="/onboarding" blockPhone>Look at my listing</Btn>
        </section>

        <AutomationChoice variant="onboarding" cardStyle={{}}>{switches}</AutomationChoice>
        </TermsGate>

        <section className="sl-section sl-stack">
          <Btn href="/dashboard" quiet blockPhone>Done for now</Btn>
          <p className="sl-p sl-muted">You stay the owner of your listing and can remove us at any time. Questions? <a className="sl-inline-link" href={`mailto:${supportEmail}`}>{supportEmail}</a></p>
          <EndMark />
        </section>
      </div>
    </Page>
  );
}
