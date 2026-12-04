-- Release 8: a lockout on failed admin sign-ins (lib/admin-lockout.ts).
-- One row per failed admin password check: a keyed hash of the caller's address
-- (never the address itself, never anything typed) and the time. Rows older than
-- a day are deleted as new ones arrive. Read and written by the service role only.
create table if not exists public.admin_auth_failures (
  id bigint generated always as identity primary key,
  ip_hash text not null check (length(ip_hash) between 16 and 64),
  created_at timestamptz not null default now()
);
create index if not exists admin_auth_failures_ip_idx on public.admin_auth_failures (ip_hash, created_at);
create index if not exists admin_auth_failures_time_idx on public.admin_auth_failures (created_at);
alter table public.admin_auth_failures enable row level security;
revoke all on table public.admin_auth_failures from anon, authenticated;
