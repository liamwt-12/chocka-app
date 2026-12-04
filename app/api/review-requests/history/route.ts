/**
 * GET /api/review-requests/history : the signed-in Stellar shop's own recent sends,
 * in words (lib/review-request-credit.ts). Counts only. 404 unless REVIEW_REQUESTS_SHOPS=on.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { shopRequestsEnabled } from '@/lib/review-requests-shop';
import { loadShopCredit, creditLines, OPENED_NOTE } from '@/lib/review-request-credit';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!shopRequestsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { data: user } = await supabaseAdmin.from('users').select('id, tenant_id, tenants ( slug ), profiles ( id )').eq('id', userId).maybeSingle();
  if (!user || (user as any).tenants?.slug !== 'stellar') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: shop } = await supabaseAdmin.from('retailers').select('id').eq('user_id', userId).eq('tenant_id', (user as any).tenant_id).maybeSingle();
  if (!shop) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    const credits = await loadShopCredit(supabaseAdmin, (shop as any).id, (user as any).profiles?.[0]?.id ?? null);
    return NextResponse.json({ sends: credits.map((c) => ({ sentAt: c.sentAt, lines: creditLines(c) })), note: credits.length ? OPENED_NOTE : null });
  } catch (e: any) {
    console.error('[review-requests/history]', e?.message || e);
    return NextResponse.json({ sends: [], note: null });
  }
}
