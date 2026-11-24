import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { consoleGate } from '@/lib/console-api';
import { loadConsoleData } from '@/lib/console-data';

// Never built ahead: it depends on the session cookie and the switch, and it writes the audit log.
export const dynamic = 'force-dynamic';

/** Console and league data. 404 while the flag is off; 401 without a funder session. */
export async function GET(request: NextRequest) {
  const gate = consoleGate(request);
  if (!gate.ok) return gate.response;

  const { data: funder } = await supabaseAdmin.from('funder_users').select('id, tenant_id, name, active').eq('id', gate.funderId).maybeSingle();
  if (!funder?.active) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  // Who looked at what: an audit log of console use (best effort; never blocks the page).
  const view = (new URL(request.url).searchParams.get('view') || 'console').replace(/[^a-z_]/g, '').slice(0, 60) || 'console';
  try { await supabaseAdmin.from('console_views').insert({ funder_user_id: funder.id, tenant_id: funder.tenant_id, view }); } catch { /* logged below if it matters */ }

  try {
    const data = await loadConsoleData(supabaseAdmin, funder.tenant_id);
    return NextResponse.json({ viewer: funder.name || null, ...data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    console.error('[console/data]', err);
    return NextResponse.json({ error: 'Could not load the console' }, { status: 500 });
  }
}
