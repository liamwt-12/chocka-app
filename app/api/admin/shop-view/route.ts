import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { PILOT_TENANT_SLUG, verifyAdminAuth } from '@/lib/pilot';
import { openShopView } from '@/lib/shop-view';

export const dynamic = 'force-dynamic';

/**
 * POST { retailerId }: a read-only summary of one Stellar shop's dashboard, for an
 * operator (lib/shop-view.ts). Behind ADMIN_PASSWORD. A POST because every opening
 * is recorded. Nothing else is written, and Google is not asked for anything.
 */
export async function POST(request: NextRequest) {
  if (!verifyAdminAuth(request.headers.get('authorization'), process.env.ADMIN_PASSWORD)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.retailerId !== 'string') return NextResponse.json({ error: 'Which shop?' }, { status: 400 });
  try {
    const { data: tenant, error } = await supabaseAdmin.from('tenants').select('id').eq('slug', PILOT_TENANT_SLUG).single();
    if (error || !tenant) throw new Error('Stellar tenant not found');
    const r = await openShopView(supabaseAdmin, body.retailerId, tenant.id);
    return r.ok ? NextResponse.json({ view: r.view }) : NextResponse.json({ error: r.error }, { status: r.status });
  } catch (e: any) {
    console.error('[shop-view]', String(e?.message).slice(0, 200));
    return NextResponse.json({ error: 'We could not load this shop. Please try again.' }, { status: 500 });
  }
}
