/**
 * GET  /api/terms : whether this shop must accept the terms, whether it has, and the wording.
 * POST /api/terms { version } : record the tick, with the time and the wording version.
 * Stellar only; OFF unless TERMS_ACCEPTANCE=on (lib/terms-acceptance.ts).
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { termsAcceptanceRequired, hasAcceptedTerms, acceptTerms } from '@/lib/terms-acceptance';
import { TERMS_ACCEPTANCE } from '@/lib/stellar-legal';

export const dynamic = 'force-dynamic';

async function loadUser(userId: string) {
  return (await supabaseAdmin.from('users').select('id, terms_accepted_at, terms_version, tenants ( slug )').eq('id', userId).maybeSingle()).data as any;
}

export async function GET(request: NextRequest) {
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!termsAcceptanceRequired()) return NextResponse.json({ required: false });
  const user = await loadUser(userId);
  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const stellar = user.tenants?.slug === 'stellar';
  return NextResponse.json({ required: stellar, accepted: stellar ? hasAcceptedTerms(user) : true, acceptedAt: user.terms_accepted_at ?? null, ...TERMS_ACCEPTANCE });
}

export async function POST(request: NextRequest) {
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  if (!termsAcceptanceRequired()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const user = await loadUser(userId);
  if (!user || user.tenants?.slug !== 'stellar') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const r = acceptTerms(body?.version);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  const { error } = await supabaseAdmin.from('users').update(r.update).eq('id', userId);
  if (error) return NextResponse.json({ error: 'We could not record that. Please try again.' }, { status: 500 });
  return NextResponse.json({ ok: true, accepted: true, acceptedAt: r.update.terms_accepted_at, version: r.update.terms_version });
}
