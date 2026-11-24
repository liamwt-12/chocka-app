/**
 * Not found. Stellar gets its own page (brand rebuild). Every other brand gets
 * Next's own built-in 404, the same component Next renders when this file does
 * not exist, so Chocka's 404 is unchanged.
 */
import NextDefaultNotFound from 'next/dist/client/components/not-found-error';
import { getRequestTenant } from '@/lib/tenant-request';
import { StellarMessage } from '@/components/stellar/Message';

export default function NotFound() {
  if (getRequestTenant().slug !== 'stellar') return <NextDefaultNotFound />;
  return (
    <StellarMessage
      title="We could not find that page"
      lines={['The link may be old, or the address may have been typed slightly wrong.', 'If you came from an email, open the link in it again. If it still does not work, write to us and we will help.']}
      action={{ label: 'Go to your home page', href: '/dashboard' }}
      help={<>Write to <a className="sl-inline-link" href="mailto:hello@stellarlocal.co.uk">hello@stellarlocal.co.uk</a> with the name of your shop.</>}
    />
  );
}
