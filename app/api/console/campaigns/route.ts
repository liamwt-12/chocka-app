/**
 * POST /api/console/campaigns : a Tarkett user adds a campaign (CAMPAIGNS=on only).
 * The one thing the console can write. It records the user's name, not their email.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { consoleGate } from '@/lib/console-api';
import { campaignsEnabled, parseCampaign } from '@/lib/campaign-data';

export async function POST(request: NextRequest) {
  const gate = consoleGate(request);
  if (!gate.ok) return gate.response;
  if (!campaignsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: funder } = await supabaseAdmin.from('funder_users').select('id, tenant_id, name, active').eq('id', gate.funderId).maybeSingle();
  if (!funder?.active) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const parsed = parseCampaign(await request.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { data, error } = await supabaseAdmin.from('campaigns').insert({ ...parsed.row, tenant_id: funder.tenant_id, created_by: `Tarkett: ${funder.name || 'console user'}` }).select('id').single();
  if (error) return NextResponse.json({ error: 'Could not save the campaign' }, { status: 500 });
  await supabaseAdmin.from('console_views').insert({ funder_user_id: funder.id, tenant_id: funder.tenant_id, view: 'campaign_added' });
  return NextResponse.json({ saved: data });
}
