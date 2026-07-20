# Slice 2 — `tenants` table + hostname middleware

Spec for review. **No code yet.** Builds on slices 0–1 (`3c14c05`), where all brand
identity is already sourced through `getTenant()` / `useTenant()` and there is exactly one
tenant (Chocka), resolved from a hardcoded constant in `lib/tenant.ts`.

Goal of this slice: introduce **(a)** the `tenants` database table with a Chocka row, and
**(b)** hostname → tenant resolution in a new root `middleware.ts` — *without changing anything
Chocka does or how it renders.* Data-level `tenant_id`, RLS, and per-tenant OAuth stay out
(slices 3–5). A second real tenant (Stellar) stays out (slice 6).

Grounding facts that shape this slice:

- **No `middleware.ts` exists.** Adding one makes code run on **every request** — the single
  biggest risk in this slice.
- `getTenant()` today is **synchronous and request-agnostic** — it reads `NEXT_PUBLIC_APP_URL` /
  `RESEND_FROM` and returns the Chocka constant. It is called from the **root layout**, server
  components (`/privacy`, `/terms`), route handlers, **all cron routes**, and `lib/email.ts`. It
  must keep working in every one of those, including cron (no request) and the build.
- After slices 0–1, `/privacy`, `/terms`, `/login`, `/dashboard`, `/onboarding`, `/no-profile`,
  `/settings` build as **○ Static (prerendered)**. This is load-bearing for the plan below —
  see "What could break Chocka".
- Hosting is **Netlify** via `@netlify/plugin-nextjs`; Next middleware runs as a **Netlify Edge
  Function** (Edge runtime — no Node APIs, no `fs`, keep it light).
- **No schema in-repo.** The existing tables live only in the Supabase dashboard, so this slice
  also starts `supabase/migrations/`.

---

## 1. The `tenants` table + the host→tenant approach

### 1a. Table (DDL sketch — mirrors the `Tenant` interface in `lib/tenant.ts`)

```sql
create table public.tenants (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text unique not null,          -- 'chocka'
  status                text not null default 'active', -- active | disabled
  hostname              text unique not null,          -- 'app.chocka.co.uk'
  hostname_aliases      text[] not null default '{}',  -- apex/www/preview/localhost
  app_url               text not null,                 -- replaces NEXT_PUBLIC_APP_URL
  brand_name            text not null,                 -- 'Chocka'
  wordmark              text not null,                 -- 'CHOCKA'
  legal_entity          text,
  marketing_url         text,
  email_from            text,                          -- replaces RESEND_FROM
  support_email         text,
  team_email            text,
  privacy_email         text,
  price_monthly_pence   integer,
  proof_location        text,
  meta_title            text,
  meta_description      text,
  palette               jsonb not null,                -- same shape as TenantPalette
  -- per-tenant OAuth (slice 5) — nullable, unused here
  google_client_id      text,
  google_client_secret  text,
  google_redirect_uri   text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
```

The column set is a 1:1 mirror of the `Tenant` / `TenantPalette` shapes so that a later
sub-step can swap the in-code registry for a DB read **with no shape change**. The seed row
reproduces `CHOCKA_BASE` in `lib/tenant.ts` **field-for-field** (palette hexes included), so the
DB is a faithful copy of today's live values, not a re-typed approximation.

Migration is **purely additive** — it creates one new table and inserts one row. It alters no
existing table, so it **cannot touch or break existing Chocka data**. (`google_client_secret`
as a plaintext column is a known smell, flagged for slice 5 — move to a secret store then.)

### 1b. Runtime resolution — **in-code registry, not a DB read (this slice)**

The important decision: **`getTenant()` does not query the database in slice 2.** Instead:

- A small **in-code registry** (`lib/tenant-registry.ts`) maps hostname (+ aliases) → the
  in-memory `Tenant` object. Today it contains exactly one entry (Chocka), so every host resolves
  to Chocka.
- `middleware.ts` reads the request `Host`, looks it up in that registry, and injects an
  `x-tenant-slug` request header.

Why not read the DB at request time yet:

- `getTenant()` is **synchronous** and called in the **root layout**. A DB read makes it async
  and forces every caller async — a large, risky change that has nothing to do with "one tenant,
  nothing breaks."
- A per-request Supabase call in **Edge middleware** adds latency and a new failure surface.

The DB table is therefore the **schema-of-record for slices 3+** (so `tenant_id` FKs can
reference `tenants(id)`), while **runtime keeps using the in-code map**. Promoting the DB table
to the runtime source (with caching) is a deliberate later sub-step, once there is a second
tenant that actually needs it.

### 1c. Middleware shape

```ts
// middleware.ts (root)
export const config = {
  // Exclude static assets so we never sit in the hot path for images/_next.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};

export function middleware(req) {
  try {
    const host = (req.headers.get('host') || '').split(':')[0].toLowerCase();
    const slug = resolveSlug(host);        // in-code registry; defaults to 'chocka'
    const headers = new Headers(req.headers);
    headers.set('x-tenant-slug', slug);
    return NextResponse.next({ request: { headers } });
  } catch {
    return NextResponse.next();            // fail-open — never take the site down
  }
}
```

Properties: **fail-open** (any error → plain `next()`, i.e. Chocka), **no DB / no Node APIs**
(Edge-safe), **asset paths excluded** from the matcher. `/api/*` is *included* so the header is
available app-wide for later slices; webhooks/cron arrive on the app host and resolve to Chocka,
which is correct for now.

---

## 2. What could break Chocka — and how this avoids it

| # | Risk | Mitigation |
|---|------|-----------|
| 1 | **Middleware runs on every request** — an exception or bad matcher = site-wide 500 or broken assets. | `try/catch` → fail-open to `next()`; tight matcher excluding `_next/static`, `_next/image`, favicon, image extensions; verify matcher against real asset URLs locally. |
| 2 | **Static → dynamic regression.** If `getTenant()` reads the injected header via `next/headers`, the root layout (which calls `getTenant()`) opts the **whole app** into dynamic rendering, flipping `/privacy`, `/terms`, `/login`, … from ○ Static to λ Dynamic. Output is identical but caching/rendering strategy regresses. | **Do not wire header consumption in slice 2.** `getTenant()` stays request-agnostic (returns Chocka). Middleware injects the header as *verified inert plumbing*. The static build stays exactly as it is. The static↔dynamic decision is made deliberately in slice 6 when a second host exists. |
| 3 | **Edge runtime limits** — middleware can't use Node APIs; the Supabase client / secrets don't belong there. | Keep middleware pure: Host string → in-code map → header. No DB, no `fs`, no secrets. |
| 4 | **Cron / build have no meaningful host.** | `getTenant()` defaults to Chocka with no header, unchanged. Per-tenant cron is explicitly slice 4, not this. |
| 5 | **Netlify may not run middleware as expected** (plugin bundling, Edge config). | Fail-open means a *bypassed* middleware still serves Chocka. Still, middleware behaviour on Netlify Edge must be confirmed in a **deploy preview before merge** (see §4 — a known gap under the current no-deploy constraint). |
| 6 | **DB migration touching live data.** | Migration is additive (one new table, one row); it alters nothing existing. Seed row is verified field-for-field against `lib/tenant.ts`. |
| 7 | **Registry "unknown host" handling.** | Only Chocka exists, so every host (chocka domains, `*.netlify.app`, `localhost`) maps to Chocka; unknown → Chocka default. No 404/holding-page logic yet — that lands with the second tenant. |

The through-line: in slice 2 the middleware and table are **real but inert for Chocka** —
present, tested, and correct, but not yet on any path that changes Chocka's behaviour or its
render mode.

---

## 3. Smallest safe first step

**Ship the middleware as inert plumbing, on its own, first.** It is the highest-risk component
(runs on every request), so proving it changes nothing is what de-risks the rest.

- **Step 1 (first commit):** add `middleware.ts` + `lib/tenant-registry.ts`. It injects
  `x-tenant-slug: chocka` on matched requests, fail-open, asset paths excluded. **No change to
  `getTenant()`, no DB.** Verify every page and asset still loads and the static/dynamic split is
  unchanged. This alone is zero-behaviour and fully testable.
- **Step 2:** add `supabase/migrations/` with the `tenants` table + Chocka seed (additive), plus
  a short README noting the pre-existing tables still live in the dashboard (their baseline is
  captured in slice 3 when they're first altered). Independent of Step 1; touches no runtime path.
- **Later (own commit, possibly slice 2.5):** make `getTenant()` consume `x-tenant-slug` — only
  when it's worth accepting the static→dynamic shift, i.e. once a second host needs distinguishing.

Steps 1 and 2 are independently revertible and neither changes what Chocka renders.

---

## 4. What you should check before it's committed

- **Build:** `next build` green, and the **route table's ○ Static / λ Dynamic split is unchanged**
  from slices 0–1 (`/privacy`, `/terms`, `/login`, `/dashboard`, `/onboarding`, `/no-profile`,
  `/settings` still ○ Static). A flip here means the header got wired in by accident.
- **Requests still serve** (served build): a page (`/login`), a static asset
  (`/_next/static/...`), an image, an API route (`/api/dashboard`), and a nested route — all load
  as before, no broken images, no latency spike.
- **Header correctness:** `x-tenant-slug: chocka` present on page/API requests, **absent on
  excluded asset paths** (confirms the matcher).
- **Fail-open:** force a throw inside the middleware body → the request is still served (as
  Chocka), not a 500.
- **`getTenant()` unchanged:** tests 14/14, and the served `:root` var block byte-matches
  slices 0–1 (the theme is still sourced identically).
- **Cron unaffected:** cron routes still resolve `getTenant()` → Chocka with no real host.
- **Migration, against a DB copy (not prod):** `tenants` created, Chocka row matches
  `lib/tenant.ts` field-for-field (palette hexes included), and **no existing table was altered**.
- **Netlify (pre-merge, needs a preview):** confirm the middleware actually runs at the edge on
  Netlify. Under the current no-push/no-deploy rule this can't be checked locally — flagged as the
  one gap to close in a deploy preview **before** this reaches production, not before the local
  commit.

---

## Out of scope (later slices, stated so it's not assumed here)
- `tenant_id` columns, backfill, composite unique constraints — **slice 3**.
- RLS / real isolation / `tenantClient` — **slice 4**.
- Per-tenant OAuth (`google_*` columns become live) — **slice 5**.
- Second real tenant (Stellar row, unknown-host 404/holding page, `getTenant()` reading the DB,
  static↔dynamic decision) — **slice 6**.
- `chocka_*` cookie/storage keys and neutral/chrome colour tokens — still deferred, unchanged.
