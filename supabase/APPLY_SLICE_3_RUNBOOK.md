# Slice 3 — prod apply runbook (deliberate, run WITH review)

Target DB: **`emilonrdyljbydtgrvof` ("MapBoost")** — the Chocka app's real database. Verify the
project ref every time. This runbook is **not** run as part of the build; it is the separate,
deliberate step. Nothing here has been executed against prod.

Order: **(0) back up → (1) capture baseline + repair (read-only) → (2) transactional apply +
verify → (3) post-apply sanity.**

---

## 0. Back up first (condition: a backup immediately before the apply)

The MapBoost project has (confirmed via `supabase backups list --project-ref emilonrdyljbydtgrvof`):

- **Daily physical backups** — retained ~7–8 days (most recent seen: `2026-07-20 05:06 UTC`).
- **PITR (point-in-time recovery)** — `supabase backups restore` restores to an arbitrary
  timestamp. This is the strongest safety net: you can roll the whole DB back to any second before
  the apply.

**Before applying:** record the **exact current UTC timestamp**; that's your PITR target if a
restore is ever needed. Optionally trigger an on-demand backup from the dashboard
(Database → Backups) if your plan offers it. Note PITR restore is a whole-database, destructive
recovery (it discards writes after the target time and re-provisions) — it's a break-glass, not a
lightweight snapshot. The transactional apply below is the *first* line of defence (auto-rollback on
a failed check); PITR is the fallback for anything catastrophic.

---

## 1. Capture the baseline + adopt migration history (read-only on data)

This makes the schema stop being dashboard-only. The dump is **read-only**; `migration repair`
writes only to the migration-history metadata table (never app data). Needs the DB password (not in
the app env) — supply it to the CLI or run these yourself.

```bash
# 1a. Dump the live public schema (schema-only), excluding tenants (its own migration).
supabase db dump --linked --schema public --exclude-table public.tenants \
  -f supabase/migrations/20260101000000_baseline.sql
#     ^ timestamp is BEFORE create_tenants (20260720000000) so history sorts:
#       baseline -> create_tenants -> add_tenant_id -> constrain_tenant_id

# 1b. Tell prod these are already applied, so a future `db push` never re-creates existing objects.
supabase migration repair --status applied 20260101000000 20260720000000

# 1c. Prove the capture is faithful: this must print an EMPTY diff.
supabase db diff --linked
```

If `db diff` is non-empty, the baseline missed something (a default/index/trigger/enum) — fix the
baseline file until the diff is empty **before** moving to step 2.

---

## 2. Transactional apply + in-transaction verification (condition: commit only if verified)

Paste the **whole** block below into the SQL editor for `emilonrdyljbydtgrvof` and run it once. It
runs 3a + 3b inside a single transaction, then verifies **inside** that transaction; any failed
check `raise exception`s, which aborts and **rolls back the entire transaction** — nothing commits
on unverified state. Only if every check passes does it reach `commit`.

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

Expected: a `VERIFY PASS` notice and a successful `COMMIT`. Any `VERIFY FAIL` (or any error) aborts
the whole thing — re-check and nothing has changed.

---

## 3. Post-apply sanity (read-only, optional)

```sql
-- Every table: 0 nulls, 1 distinct tenant (the Chocka id):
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
