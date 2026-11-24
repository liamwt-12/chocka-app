/**
 * GET /api/report?month=YYYY-MM : the signed-in shop's own monthly report, read only.
 *
 * NEW (brand rebuild). Stellar only: any other account gets 404, so Chocka has no
 * report page. Writes nothing. A month the shop cannot open (before it connected,
 * this month, or malformed) is 404.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { getTenantForRow } from '@/lib/tenant';
import { loadMonthReport, reportMonths, firstReportDate, monthName } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const userId = getSessionUserId(request);
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: user } = await supabaseAdmin.from('users').select('id, tenant_id, created_at, auto_post_enabled, auto_reply_enabled, tenants ( slug )').eq('id', userId).maybeSingle();
  if (!user || getTenantForRow(user as any).slug !== 'stellar') return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { data: profile } = await supabaseAdmin.from('profiles').select('id, business_name, city, audit_score, audit_score_after').eq('user_id', userId).maybeSingle();
  if (!profile) return NextResponse.json({ months: [], firstReport: null, report: null, shop: null, score: null });

  const months = reportMonths(user.created_at);
  const now = profile.audit_score_after ?? profile.audit_score ?? null;
  const base = {
    months: months.map((m) => ({ key: m, name: monthName(m) })),
    firstReport: firstReportDate(user.created_at),
    shop: { name: profile.business_name, city: profile.city ?? null },
    score: now === null ? null : { now, start: profile.audit_score ?? null },
  };
  if (!months.length) return NextResponse.json({ ...base, report: null });

  const asked = new URL(request.url).searchParams.get('month');
  const month = asked ?? months[0];
  if (!months.includes(month)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  try {
    const report = await loadMonthReport(supabaseAdmin, user, profile.id, month);
    return NextResponse.json({ ...base, report });
  } catch (e: any) {
    console.error('[report] could not build the report:', String(e?.message).slice(0, 200));
    return NextResponse.json({ error: 'Could not load the report' }, { status: 500 });
  }
}
