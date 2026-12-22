import { campaignImageUrl } from '@/lib/campaign-posts';
import { automationHeld } from '@/lib/shop-status';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { verifyCronSecret, unauthorizedResponse } from '@/lib/cron';
import { refreshAccessToken, isDeadGrant } from '@/lib/google';
import { loggedCreatePost } from '@/lib/change-log';
import { sendSMS, logSMS, canText } from '@/lib/twilio';
import { getTenantForRow } from '@/lib/tenant';
import { decryptSecret, userTokenAad } from '@/lib/secrets';
import { resolveAccess, MANAGER_EMBED } from '@/lib/managed-access';
import { photoUrlForPost } from '@/lib/shop-photos';
import { startBudget } from '@/lib/cron-budget';
import { isPaused, isHandsOff, asksBeforeEveryPost } from '@/lib/automation-mode';
import { APPROVAL_REQUIRED_POSTS, AWAITING_APPROVAL } from '@/lib/safe-automation';

/**
 * Most posts this route will publish in a single invocation.
 *
 * 40 posts ≈ 80 Google requests, which sits inside both the 300/min project
 * quota and a serverless function's timeout with room to spare, while still
 * being several times any batch the jittered schedule should actually produce.
 */
const MAX_POSTS_PER_RUN = 40;

export async function GET(request: NextRequest) {
  if (!verifyCronSecret(request)) return unauthorizedResponse();

  try {
    // Get all pending posts that are due
    const { data: pendingPosts } = await supabaseAdmin
      .from('scheduled_posts')
      .select(`
        *,
        profiles!inner (
          *,
          users:user_id ( *, tenants ( slug ), retailers ( connection_status, listing_confirmed_at ), ${MANAGER_EMBED} )
        )
      `)
      .eq('status', 'pending_approval')
      .lte('scheduled_for', new Date().toISOString())
      // A ceiling on how much work one invocation can take on.
      //
      // The loop below is sequential and each iteration costs two Google
      // round-trips, so an unbounded run is bounded by the function timeout
      // instead — which fails in the worst way available: part of the batch
      // published, the rest still `pending_approval`, and no error belonging to
      // any particular post to explain why.
      //
      // Nothing should ever reach this cap in normal operation. The jittered
      // schedule (lib/post-schedule.ts) spreads 180 retailers across three
      // hours and this route runs every 15 minutes, so a typical run sees
      // single figures. It is here for the abnormal case — a backlog after an
      // outage, or a schedule change that bunches posts — where the right
      // behaviour is to publish what fits and pick the rest up on the next run
      // fifteen minutes later, not to die halfway.
      .order('scheduled_for', { ascending: true })
      .limit(MAX_POSTS_PER_RUN);

    let published = 0;
    // Each post costs about a second and a quarter, so a full batch of 40 is
    // 50 seconds: inside Netlify's limit, but past the 25 the scheduler waits,
    // which raised a failure alert for a run that was working. Stop when the
    // budget is spent; this job runs every 15 minutes and picks up the rest.
    const budget = startBudget();
    let leftForNextRun = 0;

    for (const post of pendingPosts || []) {
      if (budget.exhausted()) { leftForNextRun++; continue; }
      const profile = post.profiles;
      const user = profile?.users;
      if (!user || !profile) continue;

      // Held: the listing is unconfirmed or unverified (lib/shop-status.ts).
      // The post is left exactly as it is and goes out once the hold lifts.
      const hold = automationHeld(user.retailers);
      if (hold) { console.log(`[cron:post-publisher] post ${post.id} held: ${hold}`); continue; }
      // Paused by the shop (lib/automation-mode.ts): the post stays booked and
      // goes out on the first run after the shop presses Resume.
      if (isPaused(user)) { console.log(`[cron:post-publisher] post ${post.id} not published: the shop has paused`); continue; }

      // A Stellar shop says yes to every post unless it is in hands-off. A post
      // that is booked without that yes goes back to waiting, whatever booked it.
      // (Campaign posts have their own opt-in, below.)
      if (asksBeforeEveryPost(user) && !post.approved_at && !post.campaign_brief_id) {
        await supabaseAdmin.from('scheduled_posts').update({ status: AWAITING_APPROVAL }).eq('id', post.id).eq('status', 'pending_approval');
        console.log(`[cron:post-publisher] post ${post.id} put back to waiting: the shop has not approved it`);
        continue;
      }

      // A Tarkett campaign post booked by the shop's opt-in, which it has since
      // turned off: it waits for the shop's yes like any other.
      if (post.campaign_brief_id && !post.approved_at && !user.campaign_posts_opt_in) {
        await supabaseAdmin.from('scheduled_posts').update({ status: AWAITING_APPROVAL }).eq('id', post.id).eq('status', 'pending_approval');
        console.log(`[cron:post-publisher] campaign post ${post.id} put back to waiting: the shop has not opted in`);
        continue;
      }

      // Booked under hands-off, and hands-off is no longer in force for this
      // shop (the switch was turned off, or its wording is no longer accepted):
      // a post the shop never approved itself, among its first three, goes
      // back to waiting for the shop instead of going up.
      // (Not a Tarkett campaign post: one booked without asking was booked by the
      // shop's own campaign opt-in, which does not depend on hands-off.)
      if (user.automation_mode === 'hands_off' && !isHandsOff(user) && !post.approved_at && !post.campaign_brief_id) {
        const { count: publishedSoFar } = await supabaseAdmin.from('scheduled_posts').select('id', { count: 'exact', head: true }).eq('profile_id', profile.id).eq('status', 'published');
        if ((publishedSoFar || 0) < APPROVAL_REQUIRED_POSTS) {
          await supabaseAdmin.from('scheduled_posts').update({ status: AWAITING_APPROVAL }).eq('id', post.id).eq('status', 'pending_approval');
          console.log(`[cron:post-publisher] post ${post.id} put back to waiting: hands-off is not in force for this shop`);
          continue;
        }
      }

      // Per post, not per run — one pass serves every tenant.
      const t = getTenantForRow(user);

      // Self token, or a manager's for a Route 1 retailer who never signed in
      // themselves. resolveAccess also decides WHICH id the AAD is built from —
      // the row the ciphertext lives on, which is not always this user.
      //
      // Resolved OUTSIDE the try on purpose: the catch below records a token
      // failure, and it has to record it against the account that actually owns
      // the credential.
      const access = resolveAccess(user);
      if (!access.ok) {
        console.warn(`[cron:post-publisher] skipping user ${user.id} — ${access.reason}`);
        continue;
      }

      try {
        // Refresh Google access token
        const accessToken = await refreshAccessToken(
          decryptSecret(access.encryptedToken, userTokenAad(access.aadUserId)),
        );

        // The post's photo, if it has one, SHOP_PHOTOS is on, and the photo is
        // still approved right now (lib/shop-photos.ts). Otherwise null, and
        // the post goes out as text, exactly as before.
        const photoUrl = (await photoUrlForPost(supabaseAdmin, supabaseAdmin.storage, post.photo_id))
          // A Tarkett campaign post's image, on the same terms (SHOP_PHOTOS on): lib/campaign-posts.ts.
          ?? (post.campaign_brief_id && !post.photo_id ? await campaignImageUrl(supabaseAdmin, supabaseAdmin.storage, post.campaign_brief_id) : null);
        const ctx = { db: supabaseAdmin, source: 'post-publisher' as const, userId: user.id, profileId: profile.id };

        // Publish to GBP
        let result: any;
        try {
          result = await loggedCreatePost(
            ctx, accessToken, profile.google_location_name, post.content, profile.google_account_id,
            photoUrl ? { id: post.photo_id ?? `campaign:${post.campaign_brief_id}`, url: photoUrl } : null,
          );
        } catch (err: any) {
          // Google refused the post WITH its photo (a non-OK answer, so nothing
          // was created). A photo must never be the reason a shop's post does
          // not go out, so try once more as text. Token failures are not
          // retried: they go to the handler below as they always did.
          // Only a 4xx that is not about the credential (401, 403) or pacing
          // (429) counts as "refused". After a 5xx or a timeout Google may have
          // created the post anyway, and trying again would publish it twice.
          const status = Number(/Failed to create post \((\d{3})\)/.exec(String(err?.message))?.[1] || 0);
          const refused = status >= 400 && status < 500 && ![401, 403, 429].includes(status);
          if (!photoUrl || !refused) throw err;
          console.warn(`[cron:post-publisher] post ${post.id}: Google refused the photo, publishing as text. ${String(err?.message).slice(0, 200)}`);
          result = await loggedCreatePost(ctx, accessToken, profile.google_location_name, post.content, profile.google_account_id);
        }

        // Update post status
        await supabaseAdmin
          .from('scheduled_posts')
          .update({
            status: 'published',
            google_post_id: result.name || null,
            published_at: new Date().toISOString(),
          })
          .eq('id', post.id);

        // Increment counters
        await supabaseAdmin
          .from('profiles')
          .update({
            total_auto_posts: (profile.total_auto_posts || 0) + 1,
            last_auto_post_at: new Date().toISOString(),
          })
          .eq('id', profile.id);

        // SMS notification
        if (canText(user, t)) {
          const excerpt = post.content.substring(0, 60) + (post.content.length > 60 ? '...' : '');
          const smsBody = `Posted for you: "${excerpt}" Your Google profile stays active 👍 - ${t.brandName}`;
          const sid = await sendSMS({ to: user.phone_number, body: smsBody, tenant: t });
          await logSMS(supabaseAdmin, user.id, user.phone_number, 'post_published', smsBody, sid);
        }

        published++;
      } catch (err: any) {
        console.error(`Post publish failed for post ${post.id}:`, err);

        // Check if it's a token error
        // A dead grant, or Google refusing the token outright (401). A 429 or 5xx
        // on the refresh is NOT this: the connection is fine and the post is retried.
        if (isDeadGrant(err) || (!err.message?.includes('Token refresh failed') && err.message?.includes('401'))) {
          // Against the row the credential lives on, NOT necessarily this user.
          // For a managed retailer the dead token is the operator's, and marking
          // the retailer invalid would flag every shop in the estate as broken
          // while leaving the one account that actually needs reconnecting
          // looking healthy.
          await supabaseAdmin
            .from('users')
            .update({
              token_status: 'invalid',
              token_invalid_at: new Date().toISOString(),
            })
            .eq('id', access.aadUserId);

          if (access.via === 'manager') {
            console.error(
              `[cron:post-publisher] MANAGER TOKEN FAILED (${access.aadUserId}). Every retailer ` +
                `managed by this account is now unable to publish. This needs the operator ` +
                `account reconnected — it is not a per-retailer problem.`,
            );
          }

          // Only ask someone to reconnect an account they actually control.
          // Telling 180 retailers to reconnect a Google account they never
          // connected — and cannot reach — would be both wrong and alarming.
          if (access.via === 'self' && canText(user, t)) {
            const smsBody = `Your Google connection has expired. Please reconnect at ${t.appHost}/settings so we can keep posting for you. - ${t.brandName}`;
            const sid = await sendSMS({ to: user.phone_number, body: smsBody, tenant: t });
            await logSMS(supabaseAdmin, user.id, user.phone_number, 'token_broken', smsBody, sid);
          }
        }
      }
    }

    if (leftForNextRun > 0) console.log(`[cron:post-publisher] published ${published}; ${leftForNextRun} more were due and will go on the next run`);
    return NextResponse.json({ success: true, published, remaining: leftForNextRun, partial: leftForNextRun > 0 });
  } catch (err) {
    console.error('Post publisher cron failed:', err);
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 });
  }
}
