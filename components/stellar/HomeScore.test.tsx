import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StellarHomeScore, stellarHomeLive, FIRST_SCORE_WAITING } from './HomeScore';
import { retailerForShop, JUNE_SCORE_FIELDS } from '@/lib/retailer-score';

const html = (live: ReturnType<typeof stellarHomeLive>) => renderToStaticMarkup(createElement(StellarHomeScore, { live }));
const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('the score on a connected Stellar shop\'s Home', () => {
  it('before the first connected score: a calm neutral line, and no number at all', () => {
    const out = html(stellarHomeLive({ audit_score: null, audit_score_after: null }));
    expect(out).toContain(FIRST_SCORE_WAITING);
    expect(out).toContain('Your score');
    expect(out.replace(/<[^>]+>/g, ' ')).not.toMatch(/\d/); // the words a shop reads, not the markup
    expect(out).not.toMatch(/June|public/i);
    expect(out).not.toContain('—');
  });

  it('with a connected score: that score and the floor, never the June wording', () => {
    const live = stellarHomeLive({ audit_score: 16, audit_score_after: 42 });
    expect(live).toEqual({ now: 42, start: 16 });
    const out = html(live);
    expect(out).toContain('Your listing now');
    expect(out).toContain('42');
    expect(out).not.toContain(FIRST_SCORE_WAITING);
    expect(out).not.toMatch(/June|public/i);
  });

  it('reads the connected score only: a shop with just its first reading shows that', () => {
    expect(stellarHomeLive({ audit_score: 30 })).toEqual({ now: 30, start: 30 });
    expect(stellarHomeLive(null)).toBeNull();
  });

  it('Home and the Stellar dashboard branch cannot take a June score', () => {
    expect(read('components/stellar/Home.tsx')).not.toMatch(/juneScore|BigScore|in June/);
    expect(read('components/stellar/HomeScore.tsx')).not.toMatch(/juneScore|resolveRetailerScore|\.score\b/);
    const page = read('app/dashboard/page.tsx');
    const stellarBranch = page.slice(page.indexOf("if (tenant.slug === 'stellar') {"), page.indexOf('const referralCount'));
    expect(stellarBranch).toContain('stellarHomeLive(p)');
    expect(stellarBranch).not.toMatch(/resolved|juneScore|retailer/);
  });
});

describe('the dashboard response for a shop', () => {
  const row = { name: 'Example Floors', place_id: 'p1', score: 54, band: 'Needs work', scored_at: '2026-06-21', match_confidence: 'high', connection_status: 'connected', listing_confirmed_at: null };

  it('a Stellar shop receives no June score fields', () => {
    const out = retailerForShop(row, 'stellar') as Record<string, unknown>;
    for (const k of JUNE_SCORE_FIELDS) expect(out).not.toHaveProperty(k);
    expect(out).toEqual({ name: 'Example Floors', place_id: 'p1', connection_status: 'connected', listing_confirmed_at: null });
    expect(JSON.stringify(out)).not.toContain('54');
  });

  it('a Chocka shop receives the row unchanged, and no row stays no row', () => {
    expect(retailerForShop(row, 'chocka')).toBe(row);
    expect(retailerForShop(row, null)).toBe(row);
    expect(retailerForShop(null, 'stellar')).toBeNull();
  });

  it('the dashboard route passes the retailer through retailerForShop, with the tenant', () => {
    const src = read('app/api/dashboard/route.ts');
    expect(src).toMatch(/retailer: retailerForShop\(retailer, /);
    expect(src).toContain('tenants ( slug )');
    expect(src).not.toMatch(/retailer: retailer \?\? null/);
  });
});
