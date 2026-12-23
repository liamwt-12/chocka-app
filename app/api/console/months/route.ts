import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { consoleGate } from '@/lib/console-api';
import { loadMonthByMonth } from '@/lib/console-figures';

export const dynamic = 'force-dynamic';

/** Twelve months of Google's figures across the connected shops. The same gate as the console data, and logged like it. */
export async function GET(request: NextRequest) {
  const gate = consoleGate(request);
  if (!gate.ok) return gate.response;
  const { data: funder } = await supabaseAdmin.from('funder_users').select('id, tenant_id, active').eq('id', gate.funderId).maybeSingle();
  if (!funder?.active) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const logged = (async () => { try { await supabaseAdmin.from('console_views').insert({ funder_user_id: funder.id, tenant_id: funder.tenant_id, view: 'months' }); } catch { /* best effort */ } })();
  try {
    const [months] = await Promise.all([loadMonthByMonth(supabaseAdmin, funder.tenant_id), logged]);
    return NextResponse.json(months, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    await logged;
    console.error('[console/months]', String(err?.message).slice(0, 200));
    return NextResponse.json({ error: 'Could not load the months' }, { status: 500 });
  }
}
