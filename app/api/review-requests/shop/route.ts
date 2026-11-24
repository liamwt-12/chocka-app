/**
 * POST /api/review-requests/shop : a signed-in Stellar shop previews or sends its
 * own review requests. 404 unless REVIEW_REQUESTS_SHOPS=on. lib/review-requests-shop.ts
 * explains; the shop is always the one the session belongs to, never one posted.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { getTenantBySlug } from '@/lib/tenant';
import { sendEmail } from '@/lib/email';
import { supabaseStore, loadRequestShop } from '@/lib/review-requests-data';
import { handleShopRequest, shopRequestsEnabled } from '@/lib/review-requests-shop';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!shopRequestsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { data: user } = await supabaseAdmin.from('users').select('id, tenant_id, tenants ( slug )').eq('id', userId).maybeSingle();
  if (!user || (user as any).tenants?.slug !== 'stellar') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: retailer } = await supabaseAdmin.from('retailers').select('id').eq('user_id', userId).eq('tenant_id', user.tenant_id).maybeSingle();
  if (!retailer) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const loaded = await loadRequestShop(supabaseAdmin, user.tenant_id, retailer.id);
  if (!loaded.ok) return NextResponse.json({ error: loaded.error.replace(/This shop/g, 'Your shop').replace(/the shop's/g, 'your shop\'s') }, { status: 400 });
  const body = await request.json().catch(() => ({}));
  try {
    const out = await handleShopRequest(body, { shop: loaded.shop, store: supabaseStore(supabaseAdmin), tenant: getTenantBySlug('stellar'), deps: { send: (e) => sendEmail(e) }, env: process.env });
    return NextResponse.json(out.body, { status: out.status });
  } catch (err: any) {
    console.error('[review-requests/shop]', String(err?.message || err).slice(0, 200));
    return NextResponse.json({ error: 'Something went wrong. Nothing more was sent.' }, { status: 500 });
  }
}
