/**
 * GET /api/shop-logo/<retailer id> : a shop's own logo, for the top of the review
 * request emails it sends. Public, because an email loads it with no sign-in; a logo
 * is the shop's public face, and nothing else is served here. 404 when there is none.
 */
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { PHOTO_BUCKET } from '@/lib/shop-photos';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: NextRequest, { params }: { params: { retailerId: string } }) {
  if (!UUID.test(params.retailerId || '')) return new NextResponse('Not found', { status: 404 });
  const { data } = await supabaseAdmin.from('retailers').select('logo_path').eq('id', params.retailerId).maybeSingle();
  const path = (data as any)?.logo_path as string | null | undefined;
  if (!path) return new NextResponse('Not found', { status: 404 });
  const file = await supabaseAdmin.storage.from(PHOTO_BUCKET).download(path);
  if (file.error || !file.data) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(Buffer.from(await file.data.arrayBuffer()), {
    headers: { 'Content-Type': path.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  });
}
