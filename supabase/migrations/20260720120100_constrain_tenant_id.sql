-- Slice 3b — CONSTRAIN.
-- FK to tenants(id), NOT NULL, and per-tenant unique constraints. Run ONLY after
-- 3a (20260720120000_add_tenant_id.sql) is applied and verified (tenant_id
-- populated, zero nulls). The canonical prod apply wraps 3a + 3b + verification
-- in one transaction — see supabase/APPLY_SLICE_3_RUNBOOK.md.
--
-- IMPORTANT: the single-column unique on reviews.google_review_id is
-- intentionally LEFT IN PLACE this slice. The app upserts with
-- onConflict:'google_review_id' (profile-fix/route.ts), which requires that exact
-- constraint. Dropping it and switching the code to
-- onConflict:(tenant_id, google_review_id) is slice 4, done with the code change.

do $$
declare
  t text;
  tables text[] := array[
    'users', 'profiles', 'scheduled_posts', 'reviews',
    'review_replies', 'sms_log', 'weekly_stats', 'referrals'
  ];
begin
  foreach t in array tables loop
    -- FK (idempotent guard so a re-run doesn't error)
    if not exists (select 1 from pg_constraint where conname = t || '_tenant_id_fkey') then
      execute format(
        'alter table public.%I add constraint %I foreign key (tenant_id) references public.tenants(id) on delete restrict',
        t, t || '_tenant_id_fkey'
      );
    end if;
    -- NOT NULL (no-op if already set)
    execute format('alter table public.%I alter column tenant_id set not null', t);
  end loop;
end $$;

-- Per-tenant unique constraints (additive). email + referral_code back SELECT
-- lookups, so making them composite is safe single-tenant. google_review_id ADDS
-- a composite alongside the single-column unique that the app upsert still needs.
create unique index if not exists users_tenant_email_key        on public.users   (tenant_id, email);
create unique index if not exists users_tenant_referral_code_key on public.users   (tenant_id, referral_code);
create unique index if not exists reviews_tenant_greview_id_key  on public.reviews (tenant_id, google_review_id);
