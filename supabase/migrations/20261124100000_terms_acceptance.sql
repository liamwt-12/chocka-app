-- When a shop accepted the terms at onboarding, and which version of the wording
-- it saw (lib/stellar-legal.ts LEGAL_VERSION). Written by POST /api/terms only.
-- Read only while TERMS_ACCEPTANCE=on, so the code is safe before this is applied.
--
-- ADDITIVE ONLY: two nullable columns.
alter table public.users add column if not exists terms_accepted_at timestamptz;
alter table public.users add column if not exists terms_version text;
