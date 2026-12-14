/**
 * Load Tarkett's shop list (Zurida's spreadsheet) onto the Stellar shop records,
 * then hide every record that is not on it. lib/estate-import.ts holds the rules.
 *
 * Prints COUNTS ONLY: never a shop name, a person's name or an email. Problems
 * are named by the spreadsheet's row number. The spreadsheet, the decisions
 * file and the undo files all stay outside the repo.
 *
 * Every mode is a DRY RUN unless --commit is given, and --commit also needs
 * --plan <fingerprint> from the dry run, so it writes exactly what was shown.
 *
 *   npx tsx --env-file=.env.local scripts/import-estate-list.ts import "<file.xlsx|.csv>" --decisions <decisions.json>
 *   npx tsx --env-file=.env.local scripts/import-estate-list.ts import "<file>" --decisions <json> --commit --plan <fp> --undo-file <outside-repo.json>
 *   npx tsx --env-file=.env.local scripts/import-estate-list.ts hide --expect 98
 *   npx tsx --env-file=.env.local scripts/import-estate-list.ts hide --expect 98 --commit --plan <fp> --undo-file <outside-repo.json>
 *   npx tsx --env-file=.env.local scripts/import-estate-list.ts undo <undo-file.json> [--commit]
 *
 * Decisions file (by spreadsheet row): { "same": { "8": "<record id>" }, "new": [60, 79], "irelandStatus": "hold" }
 * An uncertain row without a decision, a record matched twice, or a decision
 * naming a row or record that does not exist stops the run before anything is written.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, sep, dirname } from 'path';
import { spawnSync } from 'child_process';
import { createClient } from '@supabase/supabase-js';
import { readTable, fileShops, buildImportPlan, buildHidePlan, fileProblems, planFingerprint, type ShopRecord } from '../lib/estate-import';
import { isInviteExpired } from '../lib/invite-token';

const REPO = resolve(__dirname, '..');
const args = process.argv.slice(2);
const mode = args[0];
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const commit = args.includes('--commit');

function fail(msg: string): never { console.error(`STOPPED: ${msg}`); process.exit(1); }
function outsideRepo(p: string | undefined, what: string): string {
  if (!p) fail(`${what} is required with --commit.`);
  const abs = resolve(p);
  if (insideARepo(abs)) fail(`${what} must be outside every repo (it holds contact details).`);
  if (existsSync(abs)) fail(`${what} already exists; give a new file name so nothing is overwritten.`);
  return abs;
}
/** Inside this repo (any capitals: the disk ignores case) or inside any git work tree at all. */
function insideARepo(abs: string): boolean {
  const a = abs.toLowerCase(), r = REPO.toLowerCase();
  if (a === r || a.startsWith(r + sep)) return true;
  let dir = dirname(abs);
  while (!existsSync(dir) && dir !== dirname(dir)) dir = dirname(dir);
  return spawnSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' }).stdout.trim() === 'true';
}
const print = (title: string, o: Record<string, number>) => { console.log(title); for (const [k, v] of Object.entries(o)) console.log(`  ${k.padEnd(26)} ${v}`); };

async function main() {
  if (!['import', 'hide', 'undo'].includes(mode)) fail('First argument must be import, hide or undo.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (use --env-file).');
  console.log(`Database: ${new URL(url).hostname.split('.')[0]}  Mode: ${mode}  ${commit ? 'COMMIT' : 'DRY RUN'}`);
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: tenant } = await db.from('tenants').select('id').eq('slug', 'stellar').single();
  if (!tenant) fail('Stellar tenant not found.');

  const load = async () => {
    const { data: recs, error } = await db.from('retailers').select('id, name, town, contact_email, contact_name, user_id, list_status, listed_at').eq('tenant_id', tenant.id);
    if (error) fail(`could not read the shop records: ${error.message}`);
    const ids = (recs || []).map((r: any) => r.id);
    // Every read must succeed: a silent failure would make shops with live links look safe to hide, or lose reps on undo.
    const { data: invites, error: invError } = await db.from('retailer_invites').select('retailer_id, email, status, expires_at').in('retailer_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
    if (invError) fail(`could not read the invites: ${invError.message}`);
    const { data: reps, error: repError } = await db.from('shop_reps').select('retailer_id, rep_name, rep_email').eq('tenant_id', tenant.id);
    if (repError) fail(`could not read the reps: ${repError.message}`);
    const now = new Date();
    const records = (recs || []).map((r: any) => {
      const inv = (invites || []).filter((i: any) => i.retailer_id === r.id);
      return { ...r, invite_email: inv[0]?.email ?? null, invite_count: inv.length, has_live_link: inv.some((i: any) => i.status === 'pending' && !isInviteExpired(i.expires_at, now)) };
    });
    return { records, reps: new Map<string, any>((reps || []).map((x: any) => [x.retailer_id, x])) };
  };

  if (mode === 'import') {
    const file = args[1];
    if (!file || !existsSync(file)) fail('Give the spreadsheet path as the second argument.');
    if (insideARepo(resolve(file))) fail('The spreadsheet must not be inside any repo.');
    const decisionsPath = flag('--decisions');
    if (!decisionsPath || !existsSync(decisionsPath)) fail('Give --decisions <file.json> (your decisions on the uncertain rows).');
    const shops = fileShops(readTable(readFileSync(file), file));
    const { records, reps } = await load();
    const plan = buildImportPlan(shops, records as ShopRecord[], JSON.parse(readFileSync(decisionsPath, 'utf8')));
    print('The file:', fileProblems(shops));
    print('The plan:', plan.counts);
    console.log(`  emails kept from our record (file has none usable): ${plan.updates.filter((u) => !u.contactEmail).length}`);
    console.log(`  new shops without a usable email:                   ${plan.inserts.filter((u) => !u.contactEmail).length}`);
    console.log(`  matched records already connected:                  ${plan.updates.filter((u) => records.find((r: any) => r.id === u.recordId)?.user_id).length}`);
    if (plan.errors.length) { console.log(`\n${plan.errors.length} problem(s), nothing written:`); for (const e of plan.errors) console.log(`  - ${e}`); process.exit(1); }
    const fp = planFingerprint(plan);
    console.log(`\nPlan fingerprint: ${fp}`);
    if (!commit) { console.log('DRY RUN: nothing written. To write exactly this, add --commit --plan ' + fp + ' --undo-file <path outside the repo>'); return; }
    if (flag('--plan') !== fp) fail(`--plan does not match this plan (${fp}). The data or the file changed since the dry run: run the dry run again.`);
    const undoPath = outsideRepo(flag('--undo-file'), '--undo-file');

    const now = new Date().toISOString();
    const undo: any = { kind: 'import', at: now, tenantId: tenant.id, updated: [], inserted: [] };
    const save = () => writeFileSync(undoPath, JSON.stringify(undo, null, 1), { mode: 0o600 });
    save();
    let done = 0;
    try {
      for (const u of plan.updates) {
        const before = records.find((r: any) => r.id === u.recordId)!;
        undo.updated.push({ id: u.recordId, before: { list_status: before.list_status, listed_at: before.listed_at, contact_name: before.contact_name, contact_email: before.contact_email }, repBefore: reps.get(u.recordId) ?? null });
        save();
        const patch: any = { list_status: u.listStatus, listed_at: now, updated_at: now };
        if (u.contactName) patch.contact_name = u.contactName;
        if (u.contactEmail) patch.contact_email = u.contactEmail;
        const { error } = await db.from('retailers').update(patch).eq('id', u.recordId).eq('tenant_id', tenant.id);
        if (error) throw new Error(`update failed at file row ${u.fileRow}: ${error.message}`);
        if (u.rep) {
          const { error: e2 } = await db.from('shop_reps').upsert({ retailer_id: u.recordId, tenant_id: tenant.id, rep_name: u.rep.slice(0, 120), rep_email: reps.get(u.recordId)?.rep_name === u.rep.slice(0, 120) ? reps.get(u.recordId)?.rep_email ?? null : null, updated_at: now });
          if (e2) throw new Error(`rep not saved at file row ${u.fileRow}: ${e2.message}`);
        }
        done++;
      }
      for (const i of plan.inserts) {
        const { data, error } = await db.from('retailers').insert({
          tenant_id: tenant.id, source: 'tarkett-list', name: i.name, town: i.town, nation: i.nation === 'England/Wales' ? null : i.nation,
          contact_name: i.contactName, contact_email: i.contactEmail, list_status: i.listStatus, listed_at: now,
        }).select('id').single();
        if (error || !data) throw new Error(`add failed at file row ${i.fileRow}: ${error?.message}`);
        undo.inserted.push(data.id); save();
        if (i.rep) {
          const { error: e2 } = await db.from('shop_reps').upsert({ retailer_id: data.id, tenant_id: tenant.id, rep_name: i.rep.slice(0, 120), rep_email: null, updated_at: now });
          if (e2) throw new Error(`rep not saved at file row ${i.fileRow}: ${e2.message}`);
        }
        done++;
      }
    } finally { save(); }
    console.log(`Written: ${plan.updates.length} records updated, ${plan.inserts.length} added (${done} of ${plan.updates.length + plan.inserts.length}). Undo file saved outside the repo.`);
    return;
  }

  if (mode === 'hide') {
    const expect = Number(flag('--expect'));
    if (!Number.isInteger(expect) || expect <= 0) fail('Give --expect <number on the list>, for example --expect 98.');
    const { records } = await load();
    const plan = buildHidePlan(records as any, expect);
    print('The plan:', { records: records.length, onTheList: plan.listed, toHide: plan.hide.length, alreadyHidden: records.filter((r: any) => r.list_status === 'off').length });
    if (plan.errors.length) { console.log(`\n${plan.errors.length} problem(s), nothing written:`); for (const e of plan.errors) console.log(`  - ${e}`); process.exit(1); }
    const fp = planFingerprint(plan.hide);
    console.log(`\nPlan fingerprint: ${fp}`);
    if (!commit) { console.log('DRY RUN: nothing written. To write exactly this, add --commit --plan ' + fp + ' --undo-file <path outside the repo>'); return; }
    if (flag('--plan') !== fp) fail(`--plan does not match this plan (${fp}): run the dry run again.`);
    const undoPath = outsideRepo(flag('--undo-file'), '--undo-file');
    const undo = { kind: 'hide', at: new Date().toISOString(), tenantId: tenant.id, hidden: plan.hide.map((id) => ({ id, before: (records.find((r: any) => r.id === id) as any).list_status })) };
    writeFileSync(undoPath, JSON.stringify(undo, null, 1), { mode: 0o600 });
    for (let i = 0; i < plan.hide.length; i += 100) {
      const { error } = await db.from('retailers').update({ list_status: 'off' }).in('id', plan.hide.slice(i, i + 100)).eq('tenant_id', tenant.id).is('listed_at', null).is('user_id', null);
      if (error) fail(`hide failed after ${i} records: ${error.message}. The undo file covers all of them.`);
    }
    console.log(`Hidden: ${plan.hide.length} records (list_status off). Nothing deleted. Undo file saved outside the repo.`);
    return;
  }

  // undo
  const file = args[1];
  if (!file || !existsSync(file)) fail('Give the undo file as the second argument.');
  const u = JSON.parse(readFileSync(file, 'utf8'));
  if (u.kind === 'hide') {
    console.log(`Undo of hide: ${u.hidden.length} records go back to how they were.`);
    if (!commit) { console.log('DRY RUN: add --commit to restore.'); return; }
    let failed = 0;
    for (const h of u.hidden) { const { error } = await db.from('retailers').update({ list_status: h.before ?? 'on' }).eq('id', h.id).eq('tenant_id', u.tenantId); if (error) failed++; }
    if (failed) fail(`${failed} of ${u.hidden.length} records could not be restored. Run the undo again.`);
    console.log('Restored.');
    return;
  }
  if (u.kind !== 'import') fail('Not an undo file from this script.');
  const { records } = await load();
  const blocked = u.inserted.filter((id: string) => { const r: any = records.find((x: any) => x.id === id); return r && (r.user_id || r.invite_count); });
  console.log(`Undo of import: ${u.updated.length} records restored, ${u.inserted.length - blocked.length} added records removed, ${blocked.length} added records kept (they have a link or an account: decide by hand).`);
  if (!commit) { console.log('DRY RUN: add --commit to restore.'); return; }
  // Every write is checked; the undo can be run again safely if any fails.
  let failed = 0;
  const ok = (r: { error: any }) => { if (r.error) failed++; };
  for (const x of u.updated) {
    ok(await db.from('retailers').update(x.before).eq('id', x.id).eq('tenant_id', u.tenantId));
    if (x.repBefore) ok(await db.from('shop_reps').upsert(x.repBefore.tenant_id ? x.repBefore : { ...x.repBefore, tenant_id: u.tenantId }));
    else ok(await db.from('shop_reps').delete().eq('retailer_id', x.id));
  }
  for (const id of u.inserted) if (!blocked.includes(id)) { ok(await db.from('shop_reps').delete().eq('retailer_id', id)); ok(await db.from('retailers').delete().eq('id', id).eq('tenant_id', u.tenantId)); }
  if (failed) fail(`${failed} write(s) failed. Nothing is lost: run the undo again.`);
  console.log('Restored.');
}

main().catch((e) => fail(String(e?.message || e)));
