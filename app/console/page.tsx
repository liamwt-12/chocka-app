import { notFound } from 'next/navigation';
import { consoleEnabled } from '@/lib/funder-auth';
import { getRequestTenant } from '@/lib/tenant-request';
import ConsoleClient from './console-client';

// The Tarkett console. 404 unless TARKETT_CONSOLE_ENABLED=on, and on any address but Stellar's.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stellar Local console', robots: { index: false, follow: false } };

export default function ConsolePage() {
  if (!consoleEnabled() || getRequestTenant().slug !== 'stellar') notFound();
  return <ConsoleClient view="console" />;
}
