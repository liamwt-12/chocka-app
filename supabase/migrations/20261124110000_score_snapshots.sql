-- Every time a shop's listing is scored: when it connects, each time the monthly
-- report measures it, and any other measurement (after the first fixes, or a
-- re-check). Before this only two readings were kept (profiles.audit_score and
-- audit_score_after), so a score over time could not be shown.
--
-- `checks` holds the 14 results as measured: [{ key, label, score, max, status, detail }].
-- Only the connected scorer (lib/audit.ts) writes here; the June public-data
-- score is a different measurement and never does.
--
-- ADDITIVE ONLY: one new table. RLS on and the public roles revoked: only server
-- code (the service role) reads or writes it.
create table if not exists public.score_snapshots (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  tenant_id    uuid not null references public.tenants(id),
  measured_at  timestamptz not null default now(),
  total        integer not null check (total between 0 and 100),
  checks       jsonb not null default '[]'::jsonb,
  source       text not null check (source in ('connect', 'monthly_report', 'manual'))
);
create index if not exists score_snapshots_profile_measured_idx on public.score_snapshots (profile_id, measured_at);
create index if not exists score_snapshots_tenant_measured_idx on public.score_snapshots (tenant_id, measured_at);
alter table public.score_snapshots enable row level security;
revoke all on table public.score_snapshots from anon, authenticated;
