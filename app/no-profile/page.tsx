/**
 * The account a shop signed in with looks after no listing. Stellar's page is drawn
 * here, on the server, so it can say which Google account was used (lib/connect-help.ts,
 * a masked, signed, short-lived cookie). Every other brand gets the page as before.
 */
import { cookies } from 'next/headers';
import { getRequestTenant } from '@/lib/tenant-request';
import { STELLAR_HELP, readHelpAccount, HELP_ACCOUNT_COOKIE, splitForLink } from '@/lib/connect-help';
import { StellarMessage } from '@/components/stellar/Message';
import NoProfileClient from './no-profile-client';

export const dynamic = 'force-dynamic';

function withLinks(line: string) {
  return <>{splitForLink(line).map((x, i) => (x.link ? <a key={i} className="sl-inline-link" href={x.link}>{x.text}</a> : <span key={i}>{x.text}</span>))}</>;
}

export default function NoProfilePage() {
  const tenant = getRequestTenant();
  if (tenant.slug !== 'stellar') return <NoProfileClient />;
  const text = STELLAR_HELP.no_listing;
  const account = readHelpAccount(cookies().get(HELP_ACCOUNT_COOKIE)?.value);
  return (
    <StellarMessage
      title={text.title}
      lines={[...(account ? [`You signed in as ${account}.`] : []), text.what.replace(', and your link still works', ''), ...text.next].map(withLinks)}
      action={{ label: text.button, href: '/api/auth/callback/google?action=login' }}
      help={<>Stuck? Write to <a className="sl-inline-link" href={`mailto:${tenant.supportEmail}`}>{tenant.supportEmail}</a> or ask your Tarkett rep.</>}
    />
  );
}
