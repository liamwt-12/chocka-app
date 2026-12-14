-- The Tarkett shop list ("the 98"), on the shop records.
--
-- retailers.list_status: 'on' (on Tarkett's list), 'hold' (on the list, not
--   confirmed yet, never given a link), 'off' (not on the list: kept untouched,
--   hidden from /admin/pilot and the console, never given a link). Default 'on',
--   so applying this changes nothing anyone sees until the import runs.
-- retailers.listed_at: when the import (or an operator) put the shop on the list.
--   The hide step uses it: only records without it are hidden.
-- retailers.contact_name: the person to ask for, from Tarkett's list.
--
-- Reps stay in public.shop_reps (20261124130000_console_v2).
-- ADDITIVE ONLY: three new columns, no data changed, nothing dropped.
alter table public.retailers add column if not exists list_status text not null default 'on';
alter table public.retailers add column if not exists listed_at timestamptz;
alter table public.retailers add column if not exists contact_name text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'retailers_list_status_check') then
    alter table public.retailers add constraint retailers_list_status_check check (list_status in ('on', 'hold', 'off'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'retailers_contact_name_length') then
    alter table public.retailers add constraint retailers_contact_name_length check (contact_name is null or length(contact_name) <= 120);
  end if;
end $$;
