/**
 * Referral links are Chocka's ("you both get a free month"). Stellar has no
 * referrals and is never sold, so on the Stellar host this page does not exist.
 */
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getRequestTenant } from '@/lib/tenant-request';

export const dynamic = 'force-dynamic';

export default function ReferralLayout({ children }: { children: ReactNode }) {
  if (getRequestTenant().slug === 'stellar') notFound();
  return <>{children}</>;
}
