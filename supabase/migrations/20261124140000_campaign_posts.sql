-- Tarkett campaign posts (CAMPAIGN_POSTS, off).
--
-- campaign_briefs: a brief a named Tarkett console user wrote (text, optional
--   image in the private shop-photos bucket under campaign-briefs/), for every
--   connected shop or some regions.
-- scheduled_posts.campaign_brief_id: the shop's own post made from a brief. It
--   always waits for the shop's approval unless the shop opted in.
-- users.campaign_posts_opt_in: the shop said campaign posts may go up without
--   asking. Off by default; only the shop can turn it on.
--
-- ADDITIVE ONLY. RLS on, public roles revoked.
create table if not exists public.campaign_briefs (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants(id),
  funder_user_id     uuid references public.funder_users(id) on delete set null,
  created_by_name    text not null check (length(created_by_name) between 1 and 160),
  body               text not null check (length(body) between 1 and 1500),
  regions            text[],
  image_path         text unique,
  image_content_type text check (image_content_type is null or image_content_type in ('image/jpeg', 'image/png')),
  post_on            timestamptz not null,
  shops_sent         integer not null default 0,
  created_at         timestamptz not null default now()
);
create index if not exists campaign_briefs_tenant_idx on public.campaign_briefs (tenant_id, created_at desc);
alter table public.campaign_briefs enable row level security;
revoke all on table public.campaign_briefs from anon, authenticated;

alter table public.scheduled_posts add column if not exists campaign_brief_id uuid references public.campaign_briefs(id) on delete set null;
create index if not exists scheduled_posts_campaign_idx on public.scheduled_posts (campaign_brief_id) where campaign_brief_id is not null;

alter table public.users add column if not exists campaign_posts_opt_in boolean not null default false;
