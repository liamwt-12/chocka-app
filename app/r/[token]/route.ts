/**
 * GET /r/<token> : the link in a review request email (lib/review-request-clicks.ts).
 * Counts one opening for that send and goes straight on to the shop's Google review
 * page. Nothing else in the address is read: no rating, nothing per customer.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { verifyClickToken, isGoogleReviewLink } from '@/lib/review-request-clicks';
import { resultPage } from '@/lib/result-page';
import { getTenantBySlug } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

function notComplete() {
  const t = getTenantBySlug('stellar');
  return new NextResponse(resultPage(t, 'This link is not complete', `Check you copied the whole link from the email. If it still does not work, write to ${t.supportEmail}.`, { back: null }), { status: 404, headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' } });
}

export async function GET(_request: NextRequest, { params }: { params: { token: string } }) {
  const batchId = verifyClickToken(params.token);
  if (!batchId) return notComplete();
  const { data, error } = await supabaseAdmin.rpc('review_request_click', { p_batch: batchId });
  const link = Array.isArray(data) ? data[0] : data;
  if (error || !isGoogleReviewLink(link)) return notComplete();
  return NextResponse.redirect(link, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
