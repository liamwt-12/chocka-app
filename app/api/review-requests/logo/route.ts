/**
 * POST   /api/review-requests/logo : the signed-in Stellar shop adds or replaces its logo
 *                                    (form field "logo"), shown on its review request emails.
 * DELETE /api/review-requests/logo : removes it; the emails then show the shop's name.
 * 404 unless REVIEW_REQUESTS_SHOPS=on. The shop is always the session's own, never one posted.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getSessionUserId } from '@/lib/session';
import { getTenantBySlug } from '@/lib/tenant';
import { shopRequestsEnabled } from '@/lib/review-requests-shop';
import { PHOTO_BUCKET } from '@/lib/shop-photos';
import { prepareLogo, logoPath, logoUrl } from '@/lib/shop-logo';

export const dynamic = 'force-dynamic';

async function ownShop(request: NextRequest): Promise<{ id: string; logo_path: string | null } | null> {
  const userId = getSessionUserId(request);
  if (!userId) return null;
  const { data: user } = await supabaseAdmin.from('users').select('id, tenant_id, tenants ( slug )').eq('id', userId).maybeSingle();
  if (!user || (user as any).tenants?.slug !== 'stellar') return null;
  const { data } = await supabaseAdmin.from('retailers').select('id, logo_path').eq('user_id', userId).eq('tenant_id', user.tenant_id).maybeSingle();
  return (data as any) ?? null;
}

export async function POST(request: NextRequest) {
  if (!shopRequestsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const shop = await ownShop(request);
  if (!shop) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const file = form?.get('logo');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'Choose a logo file first.' }, { status: 400 });
  const prepared = prepareLogo(new Uint8Array(await file.arrayBuffer()));
  if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: 400 });
  const path = logoPath(shop.id, prepared.image.contentType);
  const up = await supabaseAdmin.storage.from(PHOTO_BUCKET).upload(path, Buffer.from(prepared.image.bytes), { contentType: prepared.image.contentType, upsert: true });
  if (up.error) return NextResponse.json({ error: 'We could not save that logo. Please try again.' }, { status: 500 });
  // A PNG replacing a JPEG (or the other way round) leaves the old file: remove it.
  if (shop.logo_path && shop.logo_path !== path) await supabaseAdmin.storage.from(PHOTO_BUCKET).remove([shop.logo_path]).catch(() => {});
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from('retailers').update({ logo_path: path, logo_updated_at: now }).eq('id', shop.id);
  if (error) return NextResponse.json({ error: 'We could not save that logo. Please try again.' }, { status: 500 });
  return NextResponse.json({ ok: true, url: logoUrl(getTenantBySlug('stellar').appUrl, shop.id, now), width: prepared.image.width, height: prepared.image.height });
}

export async function DELETE(request: NextRequest) {
  if (!shopRequestsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const shop = await ownShop(request);
  if (!shop) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (shop.logo_path) await supabaseAdmin.storage.from(PHOTO_BUCKET).remove([shop.logo_path]).catch(() => {});
  await supabaseAdmin.from('retailers').update({ logo_path: null, logo_updated_at: null }).eq('id', shop.id);
  return NextResponse.json({ ok: true });
}
