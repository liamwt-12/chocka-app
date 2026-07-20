# Slice 3 — `tenant_id` + backfill + in-repo schema baseline

Spec for review. **No code yet.** Builds on slice 2: the `tenants` table exists on prod (applied
manually via the SQL editor, so it is **not** in any migration-history table yet), and runtime
tenant resolution is in-code (`lib/tenant-registry.ts` + `getTenant()`).

Goal: **(a)** capture the current dashboard-only schema into an in-repo baseline migration (schema
stops being dashboard-only), and **(b)** add `tenant_id` to every data table, backfilled to the
Chocka tenant, with the FK, NOT NULL, and the per-tenant unique constraints. Real isolation
(RLS / tenant-scoped reads & writes) stays out — that is **slice 4**.

Grounding facts that shape this slice:

- **8 data tables**, all currently dashboard-only DDL: `users`, `profiles`, `scheduled_posts`,
  `reviews`, `review_replies`, `sms_log`, `weekly_stats`, `referrals`.
- The app reads/writes via the **service-role client (RLS bypassed)** — scoping is app-level today.
- **`getTenant()` is DB-free** and knows the slug `'chocka'` but **not** the Chocka tenant's
  `uuid`. So populating `tenant_id` on *new* rows this slice should be **DB-driven (column
  default)**, not app code. Code that stamps `tenant_id` explicitly belongs to slice 4, when a
  tenant-scoped client knows the id.
- **No local Postgres / Docker here**, and DB branching availability is unconfirmed (slice-2
  finding). So migrations **cannot be dry-run locally** — same constraint as slice 2.
- Target DB is **`emilonrdyljbydtgrvof` ("MapBoost")** — verify the ref every time; the
  chocka-*named* project is a different database.
- Current **global** unique constraints: `users.email`, `users.referral_code`,
  `reviews.google_review_id`. `weekly_stats(profile_id, week_start)` is already tenant-safe
  (`profile_id` is tenant-bound). `stripe_subscription_id` / `stripe_customer_id` stay global.
- **Coupled app code** (matters for the unique swaps):
  `profile-fix/route.ts:76` upserts with `onConflict: 'google_review_id'`;
  `cron/review-alerts:30` dedups by `google_review_id`;
  `auth/callback:37` selects a user by `email` with `.single()`;
  `webhook:32` / `referral:55` select a referrer by `referral_code`.

---

## 1. Capturing the live schema into an in-repo baseline (safely, accurately)

**Tool:** `supabase db dump` (pg_dump under the hood) against the real DB → the authoritative DDL.
The dump is **read-only** on prod. It needs a DB connection (the Postgres password, which is *not*
in the app env — you supply it or run the dump yourself, same wall as slice 2).

```
supabase db dump --linked --schema public -f supabase/migrations/<ts>_baseline.sql
```

- **Scope:** `public` only; exclude Supabase-managed schemas (`auth`, `storage`, …). **Exclude
  `tenants`** (`--exclude-table public.tenants`, or strip it from the dump) so the history reads
  cleanly as `baseline (8 tables)` → `create_tenants` → `slice-3`.
- **Filename timestamp must sort *before* `20260720000000_create_tenants.sql`** so ordering is
  baseline → tenants → tenant_id.
- **Reconcile history so prod never re-runs existing DDL.** Prod already has all these tables, and
  `create_tenants` was applied by hand (not recorded). Adopt the migration history with:
  ```
  supabase migration repair --status applied <baseline_version> <create_tenants_version>
  ```
  This inserts rows into `supabase_migrations.schema_migrations` marking both **already applied**,
  so a future `db push` won't try to re-create existing tables. This is the documented
  adopt-an-existing-project pattern.
- **Accuracy proof:** after writing the baseline, `supabase db diff --linked` must return
  **empty** — i.e. the in-repo migrations reproduce the live schema exactly. A non-empty diff means
  the capture missed something (a default, index, trigger, enum) and must be fixed before moving on.
- **Safety:** the dump is a read; `migration repair` writes only to the migration-history *metadata*
  table, never app data. **No app-schema change happens in this step** — which is why it's the
  smallest safe first step (§5).

---

## 2. Which tables get `tenant_id`, the column, and the backfill

**All 8 tables** get `tenant_id uuid` referencing `public.tenants(id)` `on delete restrict`
(restrict, not cascade — deleting a tenant must never silently delete its data; the existing
user→children cascade is unaffected).

**Populate existing rows *and* live inserts in one move — use a column DEFAULT.** In Postgres 11+,
`ADD COLUMN … DEFAULT <const>` backfills existing rows instantly (metadata-only) *and* every new
insert gets the value automatically. That closes the "rows written by live traffic between backfill
and NOT NULL get a null `tenant_id`" race without needing an app-code deploy first.

- The default must be a **literal uuid** (subqueries aren't allowed in `DEFAULT`). So first fetch it
  once: `select id from tenants where slug='chocka';` and paste that literal into the migration.
- Belt-and-braces backfill (no-op if the default already covered everything):
  `update X set tenant_id = (select id from tenants where slug='chocka') where tenant_id is null;`

Later (slice 4+, once app code sets `tenant_id` explicitly per tenant) the default is **dropped**,
so future multi-tenant inserts can't silently fall back to Chocka.

---

## 3. Expand / backfill / constrain order — where NOT NULL & the FK land

Per table (Chocka is small, so plain `ALTER` locks are brief):

1. **EXPAND** — `alter table X add column tenant_id uuid default '<chocka-uuid>';`
   (PG11 fast-backfills existing rows + covers live inserts).
2. **BACKFILL (safety net)** — `update X set tenant_id = (select id from tenants where slug='chocka') where tenant_id is null;`
3. **CONSTRAIN** —
   - FK: `alter table X add constraint X_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete restrict;`
   - NOT NULL: `alter table X alter column tenant_id set not null;`
   - INDEX: `create index X_tenant_id_idx on X (tenant_id);` (FKs don't auto-index the referencing column; needed for joins/filters in slice 4).

**Split into two migrations** so the backfill is verified on the real DB before constraints lock in:

- **3a — expand + backfill + index.** Verify `tenant_id` populated, 0 nulls, row counts unchanged.
- **3b — FK + NOT NULL + unique swaps (§4).** Only after 3a is verified on prod.

For a large table you'd add the FK `NOT VALID` then `VALIDATE CONSTRAINT`, and NOT NULL via a
`CHECK … NOT VALID` + validate, to avoid long locks. Chocka is small, so plain `ALTER` is fine —
the low-lock pattern is noted as optional, not needed now.

---

## 4. Unique-constraint changes → per-tenant, and what breaks if got wrong

- `users.email` → **add** `unique (tenant_id, email)`.
- `users.referral_code` → **add** `unique (tenant_id, referral_code)`.
- `reviews.google_review_id` → **add** `unique (tenant_id, google_review_id)` **but KEEP** the
  existing single-column `unique (google_review_id)` this slice.

**Why keep the single `google_review_id` unique now — the dangerous one.** The app upserts with
`onConflict: 'google_review_id'` (`profile-fix:76`). Postgres `ON CONFLICT` must name an existing
unique constraint. If we **drop** the single-column unique before the code switches to
`onConflict: 'tenant_id,google_review_id'` (and starts stamping `tenant_id`), the cron/profile-fix
review upserts throw *"no unique or exclusion constraint matching the ON CONFLICT specification"* →
review ingestion breaks. So: **keep both** uniques this slice (single keeps the app working,
composite establishes the target). **Drop the single-column unique + switch the code `onConflict`
in slice 4**, when writes become tenant-scoped and know the `tenant_id`.

**`email` / `referral_code` are safe to swap now** — they back `.single()` **SELECT** lookups
(`auth/callback:37`, `webhook:32`, `referral:55`), not upserts, so the composite doesn't change
single-tenant behaviour. But those lookups **must gain a `tenant_id` filter in slice 4**: with a
second tenant sharing an email/code, `.single()` would match 2 rows and throw. Flag, don't fix here.

**What breaks if got wrong:**
- Drop the single `google_review_id` unique too early → review upserts 500, review processing stops.
- Add composite unique / NOT NULL **before backfill is complete** → constraint violation (migration
  fails safe: the transaction rolls back), or — worse — null `tenant_id` rows slip the unique,
  since Postgres treats NULLs as distinct in a unique index.
- Swap `email`/`referral_code` and keep relying on `.single()` once a **second tenant** exists →
  auth/referral throw on 2 rows. This is exactly why the code lookups must become tenant-scoped in
  slice 4; getting the constraint right now without the slice-4 code is fine *only* while
  single-tenant.

---

## 5. What could break Chocka + the smallest safe first step

| Risk | Mitigation |
|---|---|
| Baseline **re-runs** on prod (tables already exist) → errors | `migration repair` marks baseline + `create_tenants` as applied; they never re-run on prod. |
| Live-traffic **null `tenant_id`** rows between backfill and NOT NULL | Column `DEFAULT = <chocka-uuid>` covers existing + new rows in one step. |
| `google_review_id` **`onConflict` coupling** | Keep the single-column unique this slice; drop it + switch code in slice 4. |
| `select *` now returns `tenant_id` | Harmless — code maps named fields; the extra column is ignored. |
| Locks during `ALTER` | Tables are small → brief. Low-lock (`NOT VALID`/validate) pattern noted for scale. |
| Applying to the **wrong DB** | Verify target ref `emilonrdyljbydtgrvof` ("MapBoost") on every apply. |

**Smallest safe first step:** capture the **baseline + `migration repair`** — this changes **no app
schema** (dump is read-only; repair writes only migration-history metadata), and `db diff` returning
empty proves the capture is faithful. Only after that does the `tenant_id` expand (3a) go in, then
constraints (3b). Each is independently verifiable and revertible.

---

## 6. What I check before each commit — local vs the real DB

**Local (regression guard on every commit — slice 3 is DB-only, so these should be *trivially*
unchanged; they exist to catch any accidental code change):**
- `next build` green, route ○/λ split identical to slices-0-1, tests 14/14, served `:root` bytes
  identical.
- Static review of the migration SQL: 3a is only `add column` / `update` / `create index`; 3b is
  only `add constraint` / `alter column set not null` / `create unique`; **no `drop` of the single
  `google_review_id` unique**; correct target tables; the pasted `<chocka-uuid>` literal matches
  `select id from tenants where slug='chocka'`.

**Real DB (the actual verification — not possible locally: no Postgres/Docker here):**
- **Baseline:** `supabase db diff --linked` returns **empty**.
- Prefer a **DB branch / copy** to dry-run 3a and 3b. If branching is still unavailable (slice-2
  finding), fall back to a **transactional apply on prod** — `begin; … <verify> … commit;` (or
  `rollback`) during low traffic, so a failed check backs out cleanly.
- **Post-apply checks (per table):** `select count(*) from X where tenant_id is null` = 0;
  `select count(distinct tenant_id) from X` = 1; row counts unchanged vs a pre-migration snapshot;
  `\d X` shows the FK + NOT NULL + the new composite unique; and a **functional check that the
  review upsert path still works** (the single-column `google_review_id` unique is intact).
- **Target ref** = `emilonrdyljbydtgrvof` on every apply.

The division of labour: **writing and static-checking the migrations is local**; **capturing the
baseline, `db diff`, applying 3a/3b, and all row-level verification run against the real DB** (a
branch if we can, else transactional-on-prod) — and, as in slice 2, that DB-side work needs either
the DB password or you running the SQL, and needs the Netlify/Supabase target confirmed.

---

## Out of scope (later slices, stated so nothing is assumed here)
- Drop the single `google_review_id` unique + switch `onConflict` + **tenant-scoped reads/writes**
  (add `tenant_id` filters, stamp `tenant_id` in code, drop the column default) — **slice 4**.
- RLS / `tenantClient` / restricted role — **slice 4**.
- Per-tenant OAuth (`google_*` columns go live) — **slice 5**.
- Second tenant (Stellar row, unknown-host handling, `getTenant()` reading the DB) — **slice 6**.
- `chocka_*` cookie/storage keys and neutral/chrome colour tokens — still deferred.
