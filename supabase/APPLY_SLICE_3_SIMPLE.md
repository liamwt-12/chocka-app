# Slice 3 — simplified SQL-editor apply (what was actually run)

This is the **executed** path for the slice-3 tenant_id apply on prod. It replaces the
CLI/Docker machinery in `APPLY_SLICE_3_RUNBOOK.md` Section 1 (baseline dump → `migration
repair` → `db diff`) with a SQL-editor-only preflight, because this machine has **no Docker
and no local Postgres** and those tools were more risk than they removed.

Target DB: **`emilonrdyljbydtgrvof` ("MapBoost")** — verify by ref, never by name. (There is a
decoy project literally called "chocka index" — `vxycdhyembwufoqfoqsg` — that is NOT the app DB.)

Flow: **(0) backup/PITR → (A) read-only preflight → (B) transactional apply → (C) sanity.**
Everything runs in the Supabase SQL editor. Sections 0/A/C are read-only; B is atomic and
self-rolls-back on any failed check.

**Deliberately deferred (not needed for a safe apply):** producing a baseline `.sql` and
adopting migration history via `migration repair`. That is CLI/`db push` bookkeeping, not data
safety. The migration files are all guarded (`add column if not exists`, `create index if not
exists`, FK existence checks), so a future `db push` re-attempting them is idempotent. Do the
proper history adoption later if/when a CLI+Docker setup exists.

---

## 0. Backup / PITR

See `SLICE_3_APPLY_NOTES.md` for the recorded PITR target timestamp and backup confirmation.

---

## A. Preflight (read-only) — the SQL-native stand-in for "faithful baseline"

Proves live is in the expected pre-state so any mismatch is caught before the write. Nothing
here mutates.

```sql
-- P0. Identity — eyeball you're on the right DB.
select current_database() as db, current_user as role, version();

-- P1. tenants + Chocka row must exist (Step B reads it). Expect exists=t, chocka_rows=1.
select
  to_regclass('public.tenants') is not null                   as tenants_exists,
  (select count(*) from public.tenants)                       as total_tenant_rows,
  (select count(*) from public.tenants where slug='chocka')   as chocka_rows,
  (select id from public.tenants where slug='chocka')         as chocka_id;

-- P2. All 8 target tables must exist. Expect 8 rows, present=t.
with expected(tbl) as (values
  ('users'),('profiles'),('scheduled_posts'),('reviews'),
  ('review_replies'),('sms_log'),('weekly_stats'),('referrals'))
select tbl, to_regclass('public.'||tbl) is not null as present from expected order by tbl;

-- P3. tenant_id must NOT already exist. Expect 0 rows (any row = prior partial apply → STOP).
select table_name, column_name, is_nullable, column_default
from information_schema.columns
where table_schema='public' and column_name='tenant_id'
  and table_name in ('users','profiles','scheduled_posts','reviews',
                     'review_replies','sms_log','weekly_stats','referrals')
order by table_name;

-- P4. Objects the apply will ADD must not pre-exist. Expect 0 rows each.
select conname, conrelid::regclass as on_table from pg_constraint
where conname like '%\_tenant\_id\_fkey' escape '\' order by conname;
select indexname, tablename from pg_indexes
where schemaname='public' and indexname in (
  'users_tenant_email_key','users_tenant_referral_code_key','reviews_tenant_greview_id_key',
  'users_tenant_id_idx','profiles_tenant_id_idx','scheduled_posts_tenant_id_idx',
  'reviews_tenant_id_idx','review_replies_tenant_id_idx','sms_log_tenant_id_idx',
  'weekly_stats_tenant_id_idx','referrals_tenant_id_idx') order by indexname;

-- P5. App-critical single-col unique on reviews(google_review_id) must exist (apply keeps it). Expect >=1.
select indexname, indexdef from pg_indexes
where schemaname='public' and tablename='reviews' and indexdef ilike '%(google_review_id)%';

-- P6. Row-count snapshot (informational; also surfaces which tables are empty).
select 'users' t, count(*) c from public.users
union all select 'profiles', count(*) from public.profiles
union all select 'scheduled_posts', count(*) from public.scheduled_posts
union all select 'reviews', count(*) from public.reviews
union all select 'review_replies', count(*) from public.review_replies
union all select 'sms_log', count(*) from public.sms_log
union all select 'weekly_stats', count(*) from public.weekly_stats
union all select 'referrals', count(*) from public.referrals
order by c;
```

**Branch:** if P1 shows `tenants_exists = false`, run `migrations/20260720000000_create_tenants.sql`
(additive: `create table if not exists` + one `on conflict do nothing` seed) first, then re-run preflight.

---

## B. Transactional apply (the write) — commits only on VERIFY PASS

One atomic transaction: snapshot counts → expand+backfill+index → FK+NOT NULL+per-tenant
uniques → **verify inside the transaction** → commit. Any `raise exception` (guard, VERIFY FAIL,
or any SQL error) aborts and rolls back the **entire** block; `commit` is reached only if every
check passes. Paste and run the **whole block at once**.

> Empty-table fix (learned in prod): the distinct-tenant check is `distincts > 1`, not
> `distincts <> 1`. An empty table has `count(distinct tenant_id) = 0`, which is correct — the
> original strict `= 1` wrongly failed on empty tables (e.g. `scheduled_posts`). `> 1` passes
> 0 (empty) and 1 (populated) and still fails on 2+ (cross-tenant contamination).

```sql
begin;

-- Snapshot row counts before any change (for the unchanged-count assertion).
create temp table _pre_counts on commit drop as
            select 'users'           as tbl, count(*) as c from public.users
  union all select 'profiles',           count(*) from public.profiles
  union all select 'scheduled_posts',    count(*) from public.scheduled_posts
  union all select 'reviews',            count(*) from public.reviews
  union all select 'review_replies',     count(*) from public.review_replies
  union all select 'sms_log',            count(*) from public.sms_log
  union all select 'weekly_stats',       count(*) from public.weekly_stats
  union all select 'referrals',          count(*) from public.referrals;

-- ===== 3a: expand + backfill + index =====
do $$
declare
  cid uuid;
  t   text;
  tables text[] := array['users','profiles','scheduled_posts','reviews','review_replies','sms_log','weekly_stats','referrals'];
begin
  select id into cid from public.tenants where slug = 'chocka';
  if cid is null then raise exception 'Chocka tenant row not found'; end if;
  foreach t in array tables loop
    execute format('alter table public.%I add column if not exists tenant_id uuid default %L', t, cid);
    execute format('update public.%I set tenant_id = %L where tenant_id is null', t, cid);
    execute format('create index if not exists %I on public.%I (tenant_id)', t || '_tenant_id_idx', t);
  end loop;
end $$;

-- ===== 3b: FK + NOT NULL + per-tenant uniques =====
do $$
declare
  t text;
  tables text[] := array['users','profiles','scheduled_posts','reviews','review_replies','sms_log','weekly_stats','referrals'];
begin
  foreach t in array tables loop
    if not exists (select 1 from pg_constraint where conname = t || '_tenant_id_fkey') then
      execute format('alter table public.%I add constraint %I foreign key (tenant_id) references public.tenants(id) on delete restrict', t, t || '_tenant_id_fkey');
    end if;
    execute format('alter table public.%I alter column tenant_id set not null', t);
  end loop;
end $$;
create unique index if not exists users_tenant_email_key        on public.users   (tenant_id, email);
create unique index if not exists users_tenant_referral_code_key on public.users   (tenant_id, referral_code);
create unique index if not exists reviews_tenant_greview_id_key  on public.reviews (tenant_id, google_review_id);

-- ===== VERIFY inside the transaction; raise (-> rollback) on any failure =====
do $$
declare
  t text; nulls bigint; distincts bigint; pre bigint; post bigint;
  tables text[] := array['users','profiles','scheduled_posts','reviews','review_replies','sms_log','weekly_stats','referrals'];
begin
  foreach t in array tables loop
    execute format('select count(*) from public.%I where tenant_id is null', t) into nulls;
    if nulls <> 0 then raise exception 'VERIFY FAIL: %.tenant_id has % null row(s)', t, nulls; end if;

    execute format('select count(distinct tenant_id) from public.%I', t) into distincts;
    if distincts > 1 then raise exception 'VERIFY FAIL: %.tenant_id distinct = % (expected 0 for empty or 1)', t, distincts; end if;

    execute format('select count(*) from public.%I', t) into post;
    select c into pre from _pre_counts where tbl = t;
    if pre <> post then raise exception 'VERIFY FAIL: % row count changed % -> %', t, pre, post; end if;
  end loop;
  raise notice 'VERIFY PASS: 8 tables — 0 null tenant_id, <=1 distinct tenant, row counts unchanged';
end $$;

commit;
```

Expected: a `VERIFY PASS` notice and a successful `COMMIT`.

---

## C. Post-apply sanity (read-only)

```sql
-- Every table: 0 nulls, 1 distinct tenant (the Chocka id) — empty tables show 0/0:
select 'users' t, count(*) total, count(*) filter (where tenant_id is null) nulls, count(distinct tenant_id) tenants from public.users
union all select 'profiles', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.profiles
union all select 'scheduled_posts', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.scheduled_posts
union all select 'reviews', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.reviews
union all select 'review_replies', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.review_replies
union all select 'sms_log', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.sms_log
union all select 'weekly_stats', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.weekly_stats
union all select 'referrals', count(*), count(*) filter (where tenant_id is null), count(distinct tenant_id) from public.referrals;

-- Confirm the single-column google_review_id unique is STILL present (app upsert depends on it):
select indexname from pg_indexes where tablename = 'reviews' and indexdef ilike '%(google_review_id)%';
```

Expect: `nulls = 0` everywhere; `tenants` = 1 (populated) or 0 (empty); ≥1 index row from the
second query.
