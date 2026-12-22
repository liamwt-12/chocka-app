/**
 * Campaigns: storing them, and loading what the comparison needs (lib/campaign-effect.ts).
 * OFF unless CAMPAIGNS=on. Spend, when entered, is stored and shown only to operators
 * and Tarkett users; it is never shown to a shop.
 */
import { loadMetricRanges, type MetricsDb } from './metrics';
import { onConsole } from './estate-list';
import { inChunks } from './monthly-report';
import { campaignHeadline } from './estate-console';
import { campaignEffect, campaignRanges, type Campaign, type CampaignShop, type CampaignResult } from './campaign-effect';

export function campaignsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.CAMPAIGNS || '').trim().toLowerCase() === 'on';
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Check what an operator or a Tarkett user typed. Spend is pounds, optional. */
export function parseCampaign(body: any): { ok: true; row: { name: string; regions: string[] | null; start_date: string; end_date: string; spend_pence: number | null } } | { ok: false; error: string } {
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!name) return { ok: false, error: 'Give the campaign a name.' };
  if (!validDate(body?.startDate) || !validDate(body?.endDate)) return { ok: false, error: 'Use dates like 2026-12-07 for the start and the end.' };
  if (body.endDate < body.startDate) return { ok: false, error: 'The end is before the start.' };
  const regions = typeof body?.regions === 'string' ? body.regions.split(',').map((r: string) => r.trim()).filter(Boolean).slice(0, 30) : Array.isArray(body?.regions) ? body.regions.map((r: any) => String(r).trim()).filter(Boolean).slice(0, 30) : [];
  let spend: number | null = null;
  if (body?.spend !== undefined && body.spend !== null && String(body.spend).trim() !== '') {
    const n = Number(String(body.spend).replace(/[£,\s]/g, ''));
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { ok: false, error: 'Spend must be a number of pounds, or left empty.' };
    spend = Math.round(n * 100);
  }
  return { ok: true, row: { name, regions: regions.length ? regions : null, start_date: body.startDate, end_date: body.endDate, spend_pence: spend } };
}

export function parseRegion(v: unknown): string | null | undefined {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const s = String(v).trim();
  return s.length <= 60 && /^[A-Za-z0-9À-ÿ .,'&()]+$/.test(s) ? s : undefined;
}

export interface CampaignRow { id: string; name: string; regions: string[] | null; start_date: string; end_date: string; spend_pence: number | null; created_by: string; created_at: string }

/** Every connected shop in the tenant with its region and the daily rows the campaign needs. */
export async function loadCampaignShops(db: MetricsDb, tenantId: string, c: Campaign, now: Date = new Date()): Promise<CampaignShop[]> {
  const ranges = campaignRanges(c, now);
  if (!ranges.length) return [];
  const { data: shops } = await db.from('retailers').select('id, name, region, user_id, list_status, exclude_from_count').eq('tenant_id', tenantId).not('user_id', 'is', null);
  // The same shops as the console: on Tarkett's list, not a test shop. Ten at a time, not one after another.
  const loaded = await inChunks((shops || []).filter(onConsole), 10, async (s: any): Promise<CampaignShop | null> => {
    const { data: p } = await db.from('profiles').select('id').eq('user_id', s.user_id).maybeSingle();
    if (!p?.id) return null;
    return { retailerId: s.id, name: s.name, region: s.region ?? null, rows: await loadMetricRanges(db, p.id, ranges) };
  });
  return loaded.filter((x): x is CampaignShop => x !== null);
}

export async function listCampaignsWithEffect(db: MetricsDb, tenantId: string, now: Date = new Date()): Promise<Array<{ row: CampaignRow; result: CampaignResult; headline: string }>> {
  const { data } = await db.from('campaigns').select('id, name, regions, start_date, end_date, spend_pence, created_by, created_at').eq('tenant_id', tenantId).order('start_date', { ascending: false }).limit(20);
  const out = [];
  for (const row of (data || []) as CampaignRow[]) {
    const c: Campaign = { id: row.id, name: row.name, regions: row.regions, startDate: row.start_date, endDate: row.end_date };
    const result = campaignEffect(c, await loadCampaignShops(db, tenantId, c, now), now);
    // The recorded spend and the calls beside it, never a cost per anything (lib/estate-console.ts).
    out.push({ row, result, headline: campaignHeadline(row.spend_pence, result.network) });
  }
  return out;
}
