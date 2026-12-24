/**
 * Does the database add up the history exactly as lib/console-figures.ts sumOver does?
 * Not part of `npm test`: it needs a throwaway local Postgres with nothing in it.
 *
 *   PSQL="psql -h <socket folder> -U <user> -d <empty database>" npx tsx scripts/scale-check/history-sql.pg.ts
 *
 * Made-up figures only. It refuses a database that is not on this machine's own socket.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { sumOver } from '../../lib/console-figures';
import { DAILY_METRICS, addDaysIso, type MetricRow } from '../../lib/metrics';

const [bin, ...base] = (process.env.PSQL || '').split(' ');
if (!bin || !/^\/.+/.test(base[base.indexOf('-h') + 1] || '')) { console.error('Set PSQL, with -h pointing at a local socket folder.'); process.exit(1); }
const sql = (input: string) => { const r = spawnSync(bin, [...base, '-At', '-q', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8', maxBuffer: 1e9 }); if (r.status) throw new Error(r.stderr.slice(0, 300)); return r.stdout.trim(); };
const file = (f: string) => readFileSync(new URL(`../../supabase/migrations/${f}`, `file://${__filename}`), 'utf8');

const SHOPS = 12, FROM = '2025-06-28', TO = '2026-12-23';
const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
let seed = 7; const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const held = new Map<string, MetricRow[]>();
for (let i = 1; i <= SHOPS; i++) {
  const rows: MetricRow[] = [];
  // Shop 1 has nothing. Others lose some whole days, and some days lose just one figure.
  if (i > 1) for (let d = FROM; d <= TO; d = addDaysIso(d, 1)) { if (rand() < (i % 3 ? 0 : 0.01)) continue; const drop = rand() < (i % 4 ? 0.002 : 0.02) ? Math.floor(rand() * DAILY_METRICS.length) : -1; DAILY_METRICS.forEach((metric, k) => { if (k !== drop) rows.push({ date: d, metric, value: Math.floor(rand() * 60) }); }); }
  held.set(id(i), rows);
}
const roles = ['anon', 'authenticated', 'service_role'].map((r) => `do $$ begin create role ${r}; exception when duplicate_object then null; end $$;`).join('\n');
sql(`${roles}\ncreate table public.profiles (id uuid primary key);\n${file('20261115100000_daily_metrics.sql')}\n${file('20261224100000_metric_period_sums.sql')}
insert into public.profiles values ${Array.from(held.keys()).map((x) => `('${x}')`).join(',')};
insert into public.daily_metrics (profile_id, date, metric, value) values ${Array.from(held).flatMap(([p, rows]) => rows.map((r) => `('${p}','${r.date}','${r.metric}',${r.value})`)).join(',')};`);
const periods: string[][] = [];
for (const p of Array.from(held.keys())) for (let k = 0; k < 60; k++) { const from = addDaysIso('2025-05-01', Math.floor(rand() * 620)); periods.push([p, from, addDaysIso(from, [0, 27, 30, 90][k % 4])]); }
const got = JSON.parse(sql(`select public.metric_period_sums('${JSON.stringify(periods)}');`));
let wrong = 0, whole = 0;
periods.forEach(([p, from, to], i) => { const s = sumOver(held.get(p)!)(from, to); whole += s.days >= 28 ? 1 : 0;
  // Views, calls, directions and clicks are used only where every day is held, but they must agree everywhere.
  if (JSON.stringify(got[i]) !== JSON.stringify([s.days, s.views, s.calls, s.directions, s.websiteClicks])) wrong++; });
console.log(`${periods.length} periods compared (${whole} of four weeks or more held in full), ${wrong} different`);
if (sql(`select public.metric_period_sums('[]');`) !== '[]') { console.log('an empty question should give an empty answer'); wrong++; }
const may = sql(`select string_agg(r || ':' || has_function_privilege(r, 'public.metric_period_sums(jsonb)', 'execute'), ' ' order by r) from unnest(array['anon','authenticated','service_role']) r;`);
console.log(`who may call it: ${may}`);
process.exit(wrong || may !== 'anon:false authenticated:false service_role:true' ? 1 : 0);
