-- shop_views: each time somebody at Stellar Local opens the read-only view of a
-- shop's dashboard on /admin/pilot (lib/shop-view.ts). One line per opening:
-- which shop, and when. Not who: the admin page has one shared password.
--
-- The privacy notice promises this record, so the view does not open if the line
-- cannot be written. It holds nothing about the shop beyond which one it was.
--
-- CASCADE: if a shop asks for its business record to be erased, its lines go too.
--
-- ADDITIVE ONLY: one new table, one index. RLS on and the public roles revoked:
-- only server code (the service role) reads or writes it.
create table if not exists public.shop_views (
  id           uuid primary key default gen_random_uuid(),
  retailer_id  uuid not null references public.retailers(id) on delete cascade,
  tenant_id    uuid not null references public.tenants(id),
  viewed_at    timestamptz not null default now()
);
create index if not exists shop_views_retailer_idx on public.shop_views (retailer_id, viewed_at desc);
alter table public.shop_views enable row level security;
revoke all on table public.shop_views from anon, authenticated;
