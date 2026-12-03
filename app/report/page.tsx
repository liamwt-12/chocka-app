/**
 * The monthly report on the web. NEW, Stellar only: on any other host this page
 * does not exist (404), so Chocka is unchanged.
 */
import { notFound } from 'next/navigation';
import { getRequestTenant } from '@/lib/tenant-request';
import { StellarReport } from '@/components/stellar/Report';

export const dynamic = 'force-dynamic';

export default function ReportPage() {
  if (getRequestTenant().slug !== 'stellar') notFound();
  return <StellarReport />;
}
