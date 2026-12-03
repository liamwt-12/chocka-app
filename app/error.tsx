'use client';
/**
 * Something went wrong. Stellar gets its own page (brand rebuild). For every other
 * brand this boundary throws the error on, so it reaches Next's default handler
 * exactly as it did before this file existed: Chocka is unchanged.
 */
import { useTenant } from '@/lib/tenant-context';
import { Page, Header, Footer, Btn, EndMark } from '@/components/stellar/ui';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const tenant = useTenant();
  if (tenant.slug !== 'stellar') throw error;
  return (
    <Page header={<Header centre logoVariant="endorsed" logoHref="/" />} footer={<Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />} narrow>
      <section className="sl-section sl-stack-lg" style={{ paddingTop: 56 }}>
        <h1 className="sl-h1">Something went wrong on our side</h1>
        <p className="sl-lead">Nothing on your Google listing has been changed. Please try again in a minute.</p>
        <div className="sl-row">
          <Btn onClick={() => reset()} blockPhone>Try again</Btn>
          <a className="sl-link" href="/dashboard">Go to your home page</a>
        </div>
        <p className="sl-p sl-muted">If it keeps happening, write to <a className="sl-inline-link" href={`mailto:${tenant.supportEmail}`}>{tenant.supportEmail}</a>{error.digest ? ` and quote ${error.digest}` : ''}.</p>
        <EndMark />
      </section>
    </Page>
  );
}
