import { notFound } from 'next/navigation';
import { getRequestTenant } from '@/lib/tenant-request';
import { shopRequestsEnabled } from '@/lib/review-requests-shop';
import StellarReviewRequests from '@/components/stellar/ReviewRequests';

// A Stellar shop asks its own customers for a review. 404 unless REVIEW_REQUESTS_SHOPS=on.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ask for reviews', robots: { index: false, follow: false } };

export default function ReviewRequestsPage() {
  if (!shopRequestsEnabled() || getRequestTenant().slug !== 'stellar') notFound();
  return <StellarReviewRequests />;
}
