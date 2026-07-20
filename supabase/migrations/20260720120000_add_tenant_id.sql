-- Slice 3a — EXPAND + BACKFILL.
-- Add tenant_id (default = the Chocka tenant) to all 8 data tables, backfill
-- existing rows, and index it. Column stays NULLABLE here; NOT NULL + FK +
-- per-tenant uniques are slice 3b (20260720120100_constrain_tenant_id.sql).
--
-- The DEFAULT is essential, not cosmetic: the deployed app never sets tenant_id,
-- so without a default its inserts would fail the moment NOT NULL lands in 3b.
-- A *constant* default is a metadata-only change in PG11+ (no table rewrite) and
-- backfills existing rows automatically; the explicit UPDATE is a belt-and-braces
-- safety net. The default is dropped in slice 4, once app code stamps tenant_id
-- per tenant (and reads/writes become tenant-scoped).

do $$
declare
  cid uuid;
  t   text;
  tables text[] := array[
    'users', 'profiles', 'scheduled_posts', 'reviews',
    'review_replies', 'sms_log', 'weekly_stats', 'referrals'
  ];
begin
  select id into cid from public.tenants where slug = 'chocka';
  if cid is null then
    raise exception 'Chocka tenant row not found — run the create_tenants migration first';
  end if;

  foreach t in array tables loop
    execute format('alter table public.%I add column if not exists tenant_id uuid default %L', t, cid);
    execute format('update public.%I set tenant_id = %L where tenant_id is null', t, cid);
    execute format('create index if not exists %I on public.%I (tenant_id)', t || '_tenant_id_idx', t);
  end loop;
end $$;
