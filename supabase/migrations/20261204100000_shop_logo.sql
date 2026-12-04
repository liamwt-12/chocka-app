-- A shop's own logo, shown at the top of the review request emails it sends
-- (release 7). Optional: with no logo the email shows the shop's name instead.
-- The file lives in the private shop-photos bucket under logos/; the app serves it
-- at /api/shop-logo/<retailer id> so an email can load it. Additive only.
alter table public.retailers add column if not exists logo_path text;
alter table public.retailers add column if not exists logo_updated_at timestamptz;
