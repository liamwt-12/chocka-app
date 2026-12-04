import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SCHEMA_PROBES } from './readiness';

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('the trial list flag (release 8)', () => {
  it('is one additive column, false for every shop to start with', () => {
    const sql = src('supabase/migrations/20261205110000_retailer_trial_list.sql').replace(/--.*$/gm, '').trim();
    expect(sql).toBe('alter table public.retailers add column if not exists trial_list boolean not null default false;');
    expect(SCHEMA_PROBES).toEqual(expect.arrayContaining([expect.objectContaining({ table: 'retailers', columns: 'trial_list' })]));
  });
  it('the pilot admin sets it per shop, within the Stellar tenant only, and shows a label and a filter', () => {
    const route = src('app/api/admin/pilot/route.ts');
    expect(route).toMatch(/case 'set_trial_list': \{[\s\S]*?update\(\{ trial_list: body\.trialList === true \}\)\s*\.eq\('id', body\.retailerId\)\.eq\('tenant_id', tenantRow\.id\)/);
    expect(route).toMatch(/trialList: !!r\.trial_list,/);
    const page = src('app/admin/pilot/page.tsx');
    expect(page).toMatch(/\(!trialOnly \|\| r\.trialList\)/);
    expect(page).toMatch(/>Trial list<\/span>/);
    expect(page).toMatch(/action: 'set_trial_list', retailerId: r\.id, trialList: !r\.trialList/);
  });
  it('the console Shops table can show all shops, the trial list, or the others', () => {
    expect(src('lib/console-data.ts')).toMatch(/trialList: r\.trial_list === true/);
    const client = src('app/console/console-client.tsx');
    expect(client).toMatch(/group === 'all' \|\| \(group === 'trial'\) === !!s\.trialList/);
    expect(client).toMatch(/Trial list \(\$\{/);
  });
});
