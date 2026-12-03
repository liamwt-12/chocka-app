/**
 * The invite page, Stellar's version. Presentation only: app/invite/[token]/page.tsx
 * still looks the invite up, decides what to show, and owns the POST form's target.
 *
 * No score here. The June public-data score is for operators only (/admin/pilot).
 * The shop sees, at most, three plain findings from the June data
 * (lib/june-findings.ts), or a neutral welcome when the data supports none.
 */
import InviteOpened from '@/components/InviteOpened';
import ForwardInvite from '@/components/ForwardInvite';
import { Page, Header, Footer, Btn, Eyebrow, EndMark } from './ui';

const footer = <Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />;

export function StellarInviteDeadEnd({ title, body, action }: { title: string; body: string; action?: { label: string; href: string } }) {
  return (
    <Page header={<Header centre logoVariant="endorsed" />} footer={footer} narrow>
      <section className="sl-section sl-stack-lg">
        <h1 className="sl-h1">{title}</h1>
        <p className="sl-lead">{body}</p>
        {action ? <Btn href={action.href} blockPhone>{action.label}</Btn> : null}
        <p className="sl-p sl-muted">You can also write to <a className="sl-inline-link" href="mailto:hello@stellarlocal.co.uk">hello@stellarlocal.co.uk</a> with the name of your shop.</p>
      </section>
    </Page>
  );
}

export function StellarInvite({ token, shopName, town, findings, explainerUrl }: {
  token: string; shopName: string; town: string | null; findings: string[]; explainerUrl: string | null;
}) {
  return (
    <Page header={<Header centre logoVariant="endorsed" />} footer={footer}>
      <InviteOpened token={token} />
      <div className="sl-split">
        <section className="sl-section">
          <Eyebrow>Arranged by Tarkett for</Eyebrow>
          <h1 className="sl-display">{shopName}</h1>
          {town ? <p className="sl-p sl-muted" style={{ marginTop: 10 }}>{town}</p> : null}
          <p className="sl-lead" style={{ marginTop: 28 }}>
            Stellar Local looks after your Google listing: the panel customers see when they search for you on Google or Google Maps.
          </p>
          {/* POST, not a link: fetching this page must never spend the token. */}
          <form action="/api/invite/accept" method="post" style={{ marginTop: 32 }}>
            <input type="hidden" name="token" value={token} />
            <Btn type="submit" blockPhone>Connect my Google profile</Btn>
          </form>
          <p className="sl-p sl-muted" style={{ marginTop: 12 }}>About two minutes. Works on your phone.</p>
        </section>

        <section className="sl-section" aria-labelledby="june">
          {findings.length > 0 ? (
            <>
              <Eyebrow as="h2"><span id="june">What anyone could see in June</span></Eyebrow>
              <ul className="sl-list" style={{ margin: '16px 0' }}>
                {findings.map((f) => <li key={f} className="sl-lead">{f}</li>)}
              </ul>
              <p className="sl-p sl-muted">
                From your public Google listing in June. Once you connect, we can see the rest of your listing too, and suggest what could be better. You choose what changes.
              </p>
            </>
          ) : (
            <>
              <Eyebrow as="h2"><span id="june">What happens when you connect</span></Eyebrow>
              <p className="sl-lead" style={{ marginTop: 16 }}>We show you how your listing looks to customers searching for you, and suggest what could be better. You choose what changes.</p>
            </>
          )}
        </section>

        <section className="sl-section sl-span" aria-labelledby="know">
          <h2 id="know" className="sl-h2">Three things worth knowing</h2>
          <ol className="sl-steps sl-steps--across" style={{ marginTop: 28 }}>
            <li><span className="sl-step-n" aria-hidden="true">1</span><div><h3 className="sl-h3">Use the Google account that looks after your listing</h3><p className="sl-p sl-muted" style={{ marginTop: 6 }}>The one you would use to reply to a review or change your opening times.</p></div></li>
            <li><span className="sl-step-n" aria-hidden="true">2</span><div><h3 className="sl-h3">Google will ask your permission</h3><p className="sl-p sl-muted" style={{ marginTop: 6 }}>Tick the box about business listings, then press Continue. It does not give anyone access to your emails, photos or files.</p></div></li>
            <li><span className="sl-step-n" aria-hidden="true">3</span><div><h3 className="sl-h3">Nothing changes on your listing</h3><p className="sl-p sl-muted" style={{ marginTop: 6 }}>You choose what happens next. You stay the owner, and you can remove us at any time.</p></div></li>
          </ol>
        </section>

        <section className="sl-section sl-span sl-stack-lg">
          <ForwardInvite shopName={shopName} variant="stellar" />
          {explainerUrl ? <p className="sl-p"><a className="sl-link" href={explainerUrl}>How Stellar Local works</a></p> : null}
          <p className="sl-p sl-muted">Stuck? Reply to Tarkett&apos;s email, or write to <a className="sl-inline-link" href="mailto:hello@stellarlocal.co.uk">hello@stellarlocal.co.uk</a> with the name of your shop.</p>
          <EndMark />
        </section>
      </div>
    </Page>
  );
}
