-- One row per press of Send on review requests (release 7): when, for which shop,
-- how many were asked, the Google review page the send pointed at, and how many
-- times that send's link was opened. Counts only: no customer address, name or
-- code here, and the click count is per send, never per customer. Additive.
create table if not exists public.review_request_sends (
  batch_id        uuid primary key,
  retailer_id     uuid not null references public.retailers(id) on delete cascade,
  tenant_id       uuid not null references public.tenants(id),
  sent_at         timestamptz not null default now(),
  asked           integer not null default 0 check (asked >= 0),
  review_link     text not null check (review_link like 'https://search.google.com/local/writereview?placeid=%'),
  clicks          integer not null default 0 check (clicks >= 0),
  first_click_at  timestamptz,
  last_click_at   timestamptz
);
create index if not exists review_request_sends_retailer_idx on public.review_request_sends (retailer_id, sent_at);
create index if not exists review_request_sends_tenant_idx on public.review_request_sends (tenant_id, sent_at);
alter table public.review_request_sends enable row level security;
revoke all on table public.review_request_sends from anon, authenticated;

-- Count one opening of a send's link and return where it goes. One statement, so two
-- openings at once are both counted. Callable by the service role only.
create or replace function public.review_request_click(p_batch uuid) returns text
language sql security invoker as $$
  update public.review_request_sends
     set clicks = clicks + 1, first_click_at = coalesce(first_click_at, now()), last_click_at = now()
   where batch_id = p_batch
  returning review_link;
$$;
revoke all on function public.review_request_click(uuid) from public, anon, authenticated;
