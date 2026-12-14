/**
 * POST /api/console/briefs : a Tarkett console user sends a campaign brief to the
 * connected shops (all, or some regions). 404 unless CAMPAIGN_POSTS=on and the
 * console is on. Each shop gets its own post, waiting for its approval unless it
 * opted in (lib/campaign-posts.ts). Body: { body, regions?, postOn?, image?: { data: base64, name } }.
 */
import { NextRequest, NextResponse } from 'next/server';
import { onConsole } from '@/lib/estate-list';
import { supabaseAdmin } from '@/lib/supabase';
import { consoleGate } from '@/lib/console-api';
import { campaignPostsEnabled, parseBrief, shopsForBrief, startingStatus, campaignPostEmailsEnabled, campaignPostEmail, type BriefShop } from '@/lib/campaign-posts';
import { shopContactEmail } from '@/lib/shop-notices';
import { sendEmail } from '@/lib/email';
import { getTenantBySlug } from '@/lib/tenant';
import { preparePhoto, PHOTO_BUCKET } from '@/lib/shop-photos';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const gate = consoleGate(request);
  if (!gate.ok) return gate.response;
  if (!campaignPostsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: funder } = await supabaseAdmin.from('funder_users').select('id, tenant_id, name, active').eq('id', gate.funderId).maybeSingle();
  if (!funder?.active) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const input = await request.json().catch(() => ({}));
  const parsed = parseBrief(input);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // The optional image: cleaned (location data removed) exactly like a shop's own photo.
  let image: { bytes: Uint8Array; contentType: string } | null = null;
  if (input?.image?.data) {
    const prepared = preparePhoto(Uint8Array.from(Buffer.from(String(input.image.data), 'base64')));
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: 400 });
    image = { bytes: prepared.image.bytes, contentType: prepared.image.contentType };
  }

  const { data: brief, error } = await supabaseAdmin.from('campaign_briefs').insert({
    tenant_id: funder.tenant_id, funder_user_id: funder.id, created_by_name: `Tarkett: ${funder.name || 'console user'}`.slice(0, 160),
    body: parsed.brief.body, regions: parsed.brief.regions, post_on: parsed.brief.postOn,
  }).select('id').single();
  if (error || !brief) return NextResponse.json({ error: 'Could not save the brief' }, { status: 500 });
  if (image) {
    const path = `campaign-briefs/${brief.id}.${image.contentType === 'image/png' ? 'png' : 'jpg'}`;
    const up = await supabaseAdmin.storage.from(PHOTO_BUCKET).upload(path, Buffer.from(image.bytes), { contentType: image.contentType, upsert: false });
    if (up.error) { await supabaseAdmin.from('campaign_briefs').delete().eq('id', brief.id); return NextResponse.json({ error: 'Could not store the image' }, { status: 500 }); }
    await supabaseAdmin.from('campaign_briefs').update({ image_path: path, image_content_type: image.contentType }).eq('id', brief.id);
  }

  // Every connected shop in the tenant (and the regions), each with its own post.
  const { data: rows } = await supabaseAdmin.from('retailers').select('id, region, user_id, list_status, exclude_from_count').eq('tenant_id', funder.tenant_id).is('delisted_at', null).not('user_id', 'is', null);
  // Only shops the console shows: on Tarkett's list, not a test shop.
  const listed = (rows || []).filter(onConsole);
  const userIds = listed.map((r: any) => r.user_id);
  const { data: users } = userIds.length ? await supabaseAdmin.from('users').select('id, email, managed_by_user_id, campaign_posts_opt_in, profiles ( id, google_location_name )').in('id', userIds) : { data: [] as any[] };
  const byId = new Map<string, any>((users || []).map((u: any) => [u.id, u]));
  const shops: BriefShop[] = listed.map((r: any) => {
    const u = byId.get(r.user_id);
    const p = (u?.profiles || []).find((x: any) => x.google_location_name);
    return { retailerId: r.id, region: r.region ?? null, profileId: p?.id ?? null, optedIn: !!u?.campaign_posts_opt_in, email: shopContactEmail(u) } as BriefShop & { email: string | null };
  });
  const targets = shopsForBrief(shops, parsed.brief.regions);
  let sent = 0;
  for (const s of targets) {
    const { error: e } = await supabaseAdmin.from('scheduled_posts').insert({ profile_id: s.profileId, content: parsed.brief.body, scheduled_for: parsed.brief.postOn, status: startingStatus(s), campaign_brief_id: brief.id });
    if (e) { console.error(`[console/briefs] post for ${s.retailerId} not made: ${e.message.slice(0, 120)}`); continue; }
    sent++;
    // A short plain-text note to the shop's own address (CAMPAIGN_POST_EMAILS, off).
    const to = (s as any).email as string | null;
    if (to && campaignPostEmailsEnabled()) {
      const t = getTenantBySlug('stellar');
      const mail = campaignPostEmail({ postOn: parsed.brief.postOn, optedIn: s.optedIn, homeUrl: `${t.appUrl}/dashboard`, brandName: t.brandName });
      await sendEmail({ to, subject: mail.subject, text: mail.text, tenant: t });
    }
  }
  await supabaseAdmin.from('campaign_briefs').update({ shops_sent: sent }).eq('id', brief.id);
  await supabaseAdmin.from('console_views').insert({ funder_user_id: funder.id, tenant_id: funder.tenant_id, view: 'brief_sent' });
  return NextResponse.json({ saved: { id: brief.id, shops: sent } });
}
