import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { getTenantForRow } from '@/lib/tenant';
import { loadShopRows, shopMonths } from '@/lib/shop-figures';

export const dynamic = 'force-dynamic';

/**
 * GET: the signed-in Stellar shop's own figures by month (lib/shop-figures.ts).
 * Apart from /api/dashboard so Home does not wait for it. Reads our records only.
 */
export async function GET(request: NextRequest) {
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  try {
    const { data: user, error } = await supabaseAdmin.from('users').select('id, tenants ( slug )').eq('id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!user || getTenantForRow(user as any).slug !== 'stellar') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const { data: profile, error: profileError } = await supabaseAdmin.from('profiles').select('id').eq('user_id', userId).maybeSingle();
    if (profileError) throw new Error(profileError.message);
    return NextResponse.json({ months: profile ? shopMonths(await loadShopRows(supabaseAdmin, profile.id)) : [] });
  } catch (e: any) {
    console.error('[figures]', String(e?.message).slice(0, 200));
    return NextResponse.json({ error: 'Could not load' }, { status: 500 });
  }
}
