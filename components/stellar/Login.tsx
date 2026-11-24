'use client';
/**
 * Sign in, Stellar's version. Presentation only, except for one deliberate change
 * (flagged in the brand-build notes): a "Sign in with Google" button for shops that
 * are ALREADY connected. Before this, the Stellar page had no way back in once the
 * 30-day session ran out. The callback already signs a returning shop in and still
 * refuses anyone new without an invite (app/api/auth/callback/google), so the gate
 * is unchanged.
 */
import { Page, Header, Footer, Btn, Notice } from './ui';

export function StellarLogin({ errorCode, onGoogle, teamEmail, fundedBy }: { errorCode: string | null; onGoogle: () => void; teamEmail: string; fundedBy: string | null }) {
  return (
    <Page header={<Header centre logoVariant="endorsed" />} footer={<Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />} narrow>
      <section className="sl-section sl-stack-lg">
        <h1 className="sl-h1">Sign in</h1>
        <p className="sl-lead">For shops already connected to Stellar Local.</p>

        {errorCode === 'invite_required' && (
          <Notice tone="error" role="alert" title="We could not find a shop for that Google account">
            <p className="sl-p">Stellar Local is invite-only, so nothing was set up and the access you just gave has been handed straight back to Google.
              If you were expecting an invite, or used a different Google account before, write to <a className="sl-inline-link" href={`mailto:${teamEmail}`}>{teamEmail}</a> and we will sort it out.</p>
          </Notice>
        )}
        {errorCode === 'scope_missing' && (
          <Notice tone="error" role="alert" title="Google did not give us access to your listing">
            <p className="sl-p">Try again, and on Google&apos;s screen tick the box about business listings before you press Continue.
              If it keeps happening, write to <a className="sl-inline-link" href={`mailto:${teamEmail}`}>{teamEmail}</a>.</p>
          </Notice>
        )}
        {errorCode === 'auth_failed' && (
          <Notice tone="error" role="alert" title="Signing in did not work">
            <p className="sl-p">Nothing was changed. Please try again in a minute.</p>
          </Notice>
        )}

        <div className="sl-stack">
          <Btn onClick={onGoogle} blockPhone>Sign in with Google</Btn>
          <p className="sl-p sl-muted">Use the Google account you connected your shop with.</p>
        </div>

        <details className="sl-box sl-box--quiet">
          <summary className="sl-link" style={{ cursor: 'pointer' }}>What signing in does</summary>
          <div className="sl-stack" style={{ marginTop: 12 }}>
            <p className="sl-p">Google checks it is you and sends you back here. Stellar Local can manage your Google business listing. Not your emails, photos, files or calendar: Google enforces that.</p>
            <p className="sl-p">You can remove our access at any time at <a className="sl-inline-link" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">myaccount.google.com/permissions</a>.</p>
          </div>
        </details>
      </section>

      <section className="sl-section sl-stack">
        <h2 className="sl-h2">New to Stellar Local?</h2>
        <p className="sl-p">It is invite-only. {fundedBy ? `Your ${fundedBy} rep can set you up, or write to ` : 'Write to '}
          <a className="sl-inline-link" href={`mailto:${teamEmail}`}>{teamEmail}</a> and we will send your shop a link.</p>
      </section>
    </Page>
  );
}
