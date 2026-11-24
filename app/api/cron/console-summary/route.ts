/**
 * The monthly summary email to named Tarkett recipients. OFF unless
 * CONSOLE_SUMMARY_EMAILS=on and the console itself is on. Each recipient is claimed
 * for the month BEFORE sending (funder_users.summary_sent_for), so a second run never
 * sends twice; a refused send puts the claim back.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { verifyCronSecret, unauthorizedResponse } from '@/lib/cron';
import { consoleEnabled } from '@/lib/funder-auth';
import { consoleSummaryEnabled, consoleSummaryEmail } from '@/lib/console-summary';
import { loadConsoleData } from '@/lib/console-data';
import { sendEmail } from '@/lib/email';
import { getTenantBySlug } from '@/lib/tenant';
import { previousMonth } from '@/lib/metrics';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();
  if (!consoleSummaryEnabled() || !consoleEnabled()) return NextResponse.json({ success: true, skipped: 'switched off', sent: 0 });
  const t = getTenantBySlug('stellar');
  const { data: tenantRow } = await supabaseAdmin.from('tenants').select('id').eq('slug', 'stellar').single();
  if (!tenantRow) return NextResponse.json({ error: 'Stellar tenant not found' }, { status: 500 });
  const monthKey = previousMonth(new Date()).from.slice(0, 7);
  const { data: people, error } = await supabaseAdmin.from('funder_users').select('id, email, name, summary_sent_for').eq('tenant_id', tenantRow.id).eq('active', true).eq('receives_summary', true);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const due = (people || []).filter((p: any) => p.summary_sent_for !== monthKey);
  if (!due.length) return NextResponse.json({ success: true, sent: 0, month: monthKey });
  const data = await loadConsoleData(supabaseAdmin, tenantRow.id);
  let sent = 0;
  for (const p of due) {
    const { data: claimed } = await supabaseAdmin.from('funder_users').update({ summary_sent_for: monthKey }).eq('id', p.id).or(`summary_sent_for.is.null,summary_sent_for.neq.${monthKey}`).select('id');
    if (!claimed?.length) continue;
    const mail = consoleSummaryEmail(data, { consoleUrl: `${t.appUrl}/console/summary`, logoUrl: `${t.appUrl}/brand/stellar/logo-email.png`, recipientName: p.name });
    const ok = await sendEmail({ to: p.email, subject: mail.subject, text: mail.text, html: mail.html, tenant: t });
    if (ok) sent++;
    else await supabaseAdmin.from('funder_users').update({ summary_sent_for: p.summary_sent_for ?? null }).eq('id', p.id);
  }
  return NextResponse.json({ success: true, sent, month: monthKey });
}
