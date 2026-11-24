-- Google performance data, part two: what people searched for, and campaigns.
--
-- search_keywords_monthly: Google's monthly search terms for a shop's listing
-- (Business Profile Performance API, locations.searchkeywords.impressions.monthly).
-- Google gives either a count of unique users (`value`) or, for a low-volume term,
-- only an upper bound (`threshold`): never both. Fetched only with SEARCH_KEYWORDS=on.
--
-- campaigns: a named period (and optionally regions, and spend) entered by an
-- operator or a Tarkett user, so performance during it can be set against the
-- period before and the same weeks last year. Nothing here claims cause.
--
-- retailers.region: the region a shop belongs to, for campaigns and the console.
--
-- ADDITIVE ONLY: two new tables and one nullable column. RLS on, public roles revoked.
create table if not exists public.search_keywords_monthly (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id),
  month       date not null check (extract(day from month) = 1),
  keyword     text not null check (length(keyword) between 1 and 200),
  value       integer check (value >= 0),
  threshold   integer check (threshold >= 0),
  fetched_at  timestamptz not null default now(),
  primary key (profile_id, month, keyword),
  check ((value is null) <> (threshold is null))
);
create index if not exists search_keywords_monthly_tenant_month_idx on public.search_keywords_monthly (tenant_id, month);
alter table public.search_keywords_monthly enable row level security;
revoke all on table public.search_keywords_monthly from anon, authenticated;

create table if not exists public.campaigns (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id),
  name         text not null check (length(name) between 1 and 120),
  -- null means every region
  regions      text[],
  start_date   date not null,
  end_date     date not null check (end_date >= start_date),
  spend_pence  integer check (spend_pence >= 0),
  created_by   text not null,
  created_at   timestamptz not null default now()
);
create index if not exists campaigns_tenant_start_idx on public.campaigns (tenant_id, start_date);
alter table public.campaigns enable row level security;
revoke all on table public.campaigns from anon, authenticated;

alter table public.retailers add column if not exists region text;
