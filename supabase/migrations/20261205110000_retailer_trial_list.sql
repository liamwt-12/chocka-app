-- Release 8: mark the shops on Tarkett's trial list (Zurida's file), so the pilot
-- admin and the console can show them apart from the wider store-locator group.
-- Additive; every existing shop starts false. Set per shop from /admin/pilot.
alter table public.retailers add column if not exists trial_list boolean not null default false;
