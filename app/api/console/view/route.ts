/**
 * POST /api/console/view { view } : the person moved to another console tab.
 * The figures are already in their browser, so nothing is loaded again, but the
 * view is still written to the audit log (console_views), and somebody whose
 * access has ended is still turned away.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { consoleGate } from '@/lib/console-api';

export const dynamic = 'force-dynamic';

const VIEWS = ['console', 'league', 'summary'];

export async function POST(request: NextRequest) {
  const gate = consoleGate(request);
  if (!gate.ok) return gate.response;
  const { data: funder } = await supabaseAdmin.from('funder_users').select('id, tenant_id, active').eq('id', gate.funderId).maybeSingle();
  if (!funder?.active) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const { view } = await request.json().catch(() => ({}));
  if (!VIEWS.includes(view)) return NextResponse.json({ error: 'Unknown page' }, { status: 400 });
  const { error } = await supabaseAdmin.from('console_views').insert({ funder_user_id: funder.id, tenant_id: funder.tenant_id, view });
  if (error) return NextResponse.json({ error: 'Not recorded' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
