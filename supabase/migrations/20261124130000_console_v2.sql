-- The Tarkett console, extended.
--
-- console_views: who looked at what, and when (an audit log of console use).
-- shop_reps: which Tarkett rep looks after which shop, imported from a CSV by an
--   operator. Tarkett's own staff details; nothing about a shop's customers.
-- funder_users.receives_summary / summary_sent_for: who gets the monthly summary
--   email (CONSOLE_SUMMARY_EMAILS, off), and the month last sent, so it goes once.
--
-- ADDITIVE ONLY: two new tables, two new columns. RLS on, public roles revoked.
create table if not exists public.console_views (
  id              uuid primary key default gen_random_uuid(),
  funder_user_id  uuid not null references public.funder_users(id) on delete cascade,
  tenant_id       uuid not null references public.tenants(id),
  view            text not null check (length(view) between 1 and 60),
  viewed_at       timestamptz not null default now()
);
create index if not exists console_views_user_idx on public.console_views (funder_user_id, viewed_at desc);
alter table public.console_views enable row level security;
revoke all on table public.console_views from anon, authenticated;

create table if not exists public.shop_reps (
  retailer_id  uuid primary key references public.retailers(id) on delete cascade,
  tenant_id    uuid not null references public.tenants(id),
  rep_name     text not null check (length(rep_name) between 1 and 120),
  rep_email    text check (rep_email is null or length(rep_email) <= 200),
  updated_at   timestamptz not null default now()
);
alter table public.shop_reps enable row level security;
revoke all on table public.shop_reps from anon, authenticated;

alter table public.funder_users add column if not exists receives_summary boolean not null default false;
alter table public.funder_users add column if not exists summary_sent_for text check (summary_sent_for is null or summary_sent_for ~ '^\d{4}-\d{2}$');
