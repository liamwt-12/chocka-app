import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { verifyCronSecret, unauthorizedResponse, admitEntitled } from '@/lib/cron';
import { sendSMS, logSMS, canText } from '@/lib/twilio';
import { sendEmail } from '@/lib/email';
import { getTenantForRow } from '@/lib/tenant';
import { purgeReviewRequests } from '@/lib/review-requests-data';

export async function GET(request: NextRequest) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  // Daily clear-out of review request records (lib/review-requests.ts):
  // per-email rows after 30 days, "already asked" after 365. Two deletes, so
  // well inside this job's time. First, so a slow onboarding run cannot crowd
  // it out. It never throws: if it fails (for example, before its migration is
  // applied) that is logged and the onboarding sequence runs as before.
  const purge = await purgeReviewRequests(supabaseAdmin, new Date());
  if (purge.ok) console.log(`[cron:onboarding-sequence] review requests cleared: ${purge.requestsDeleted} sent-email rows older than 30 days, ${purge.historyDeleted} "already asked" entries older than 365 days`);
  else console.warn(`[cron:onboarding-sequence] review request clear-out did not run: ${purge.detail}`);

  try {
    // Get users in onboarding (steps 0-7)
    // tenants ( slug ) is embedded so each user's brand is known at send time —
    // this route builds its own query rather than using getActiveUsersWithProfiles.
    // The entitlement filter runs in JS rather than SQL for the same reason as
    // getActiveUsersWithProfiles — a zero-price tenant is entitled without ever
    // reaching 'active', and price is not a column on tenants. This route keeps
    // its own query for the onboarding_step window, so it has to apply the gate
    // itself; the two must not diverge. admitEntitled() is what keeps them from
    // diverging: it is the single place the filter and its counts live, so this
    // route cannot drift from the shared one or go quiet about what it admitted.
    const { data: users } = await supabaseAdmin
      .from('users')
      .select('*, profiles(*), tenants ( slug )')
      .gte('onboarding_step', 0)
      .lte('onboarding_step', 7);

    let sent = 0;

    // <any> for the same reason getActiveUsersWithProfiles pins its return type:
    // the loop below reads far more of the row than the gate's constraint names.
    for (const user of admitEntitled<any>(users || [], 'onboarding-sequence')) {
      // Texts only (and the welcome email that goes with the first one): never a Stellar account.
      if (!canText(user, getTenantForRow(user))) continue;
      const profile = user.profiles?.[0];

      // Per user, not per run — one pass serves every tenant.
      const t = getTenantForRow(user);

      const daysSinceSignup = Math.floor(
        (Date.now() - new Date(user.created_at).getTime()) / (1000 * 60 * 60 * 24)
      );

      // Check if we already sent today (deduplication)
      const today = new Date().toISOString().split('T')[0];
      const { data: sentToday } = await supabaseAdmin
        .from('sms_log')
        .select('id')
        .eq('user_id', user.id)
        .eq('message_type', `onboarding_day${daysSinceSignup}`)
        .gte('created_at', `${today}T00:00:00Z`)
        .limit(1);

      if (sentToday && sentToday.length > 0) continue;

      const firstName = (user.name || '').split(' ')[0] || 'there';
      let smsBody = '';

      switch (daysSinceSignup) {
        case 0:
          smsBody = `Welcome to ${t.brandName}, ${firstName}! We're managing your Google profile now. Your first post goes out this week. - ${t.brandName}`;

          // Also send welcome email
          if (user.email) {
            await sendEmail({
              to: user.email,
              subject: `Welcome to ${t.brandName}!`,
              html: `
                <div style="font-family: 'Helvetica Neue', sans-serif; max-width: 500px; margin: 0 auto; padding: 32px;">
                  <h2 style="color: ${t.palette.routeAccent};">Welcome to ${t.brandName}, ${firstName}!</h2>
                  <p style="color: #374151; line-height: 1.6;">We're now managing your Google Business Profile. Here's what happens next:</p>
                  <ul style="color: #374151; line-height: 2;">
                    <li>This week, we'll write and publish your first Google post</li>
                    <li>When reviews come in, we'll handle them</li>
                    <li>Every Monday at 7am, you'll get a stats text</li>
                  </ul>
                  <p style="color: #374151;">That's it. We do the work, you get the calls.</p>
                  <p style="color: #6b7280; font-size: 14px; margin-top: 24px;">— The ${t.brandName} team</p>
                </div>
              `,
              tenant: t,
            });
          }
          break;

        case 1:
          if (!profile) continue;
          // Only send if they have a post
          const { data: posts } = await supabaseAdmin
            .from('scheduled_posts')
            .select('id')
            .eq('profile_id', profile.id)
            .eq('status', 'published')
            .limit(1);

          if (posts && posts.length > 0) {
            smsBody = `Your first Google post is live, ${firstName}! Your profile is already more active than most. - ${t.brandName}`;
          }
          break;

        case 3:
          smsBody = `Quick check-in, ${firstName}. Everything's running smoothly on your Google profile. Any questions? Just reply to this text. - ${t.brandName}`;
          break;

        case 7:
          smsBody = `One week with ${t.brandName}, ${firstName}! Your first stats summary is coming tomorrow morning. - ${t.brandName}`;
          break;

        default:
          continue;
      }

      if (!smsBody) continue;

      const sid = await sendSMS({ to: user.phone_number, body: smsBody, tenant: t });
      await logSMS(supabaseAdmin, user.id, user.phone_number, `onboarding_day${daysSinceSignup}`, smsBody, sid);

      // Update onboarding step
      await supabaseAdmin
        .from('users')
        .update({ onboarding_step: daysSinceSignup })
        .eq('id', user.id);

      sent++;
    }

    return NextResponse.json({ success: true, sent });
  } catch (err) {
    console.error('Onboarding cron failed:', err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
