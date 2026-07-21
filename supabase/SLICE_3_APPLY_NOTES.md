# Slice 3 apply — live notes (durable scratch)

Companion to `APPLY_SLICE_3_RUNBOOK.md`. Records the exact state captured during the
deliberate prod apply so it survives across sessions.

## Target DB (verify by ref, NOT by name)

- **Use:** `emilonrdyljbydtgrvof` — **"MapBoost"** (the Chocka app's real database).
- **Do NOT use:** `vxycdhyembwufoqfoqsg` — "chocka index" (deceptive name; wrong DB).

## Section 0 — backup / PITR (done 2026-07-21)

- **PITR target timestamp (break-glass rollback floor):**

  ```
  2026-07-21 08:36:40 UTC   (2026-07-21T08:36:40Z, epoch 1784623000)
  ```

  Roll back to any second BEFORE this time to reach the pre-apply known-good state.
  Valid only because the apply (Section 2) runs after this timestamp. If many hours
  pass before the apply, re-capture a fresher timestamp so a restore discards fewer
  legitimate writes.

- Backup safety net at capture time: daily PHYSICAL backups on MapBoost, most recent
  `2026-07-21 05:08:42 UTC`, ~7–8 days retained. PITR available.
- Manual on-demand backup: user triggered one from the dashboard (Database → Backups)
  for extra safety before the apply.

## Progress checklist

Slice 3 was applied via the **simplified SQL-editor flow** (`APPLY_SLICE_3_SIMPLE.md`), not the
CLI/Docker path — this machine has no Docker or local Postgres, so the CLI dump/diff/repair
machinery was dropped as bookkeeping-only (see that doc's "deferred" note).

- [x] Section 0 — backup + PITR timestamp recorded
- [x] Section 1 (replaced) — read-only SQL preflight passed (tenants+chocka ok, no tenant_id yet, reviews unique present)
- [x] Section 2 — transactional apply committed on VERIFY PASS
- [x] Section 3 — post-apply sanity PASSED: 0 nulls all 8 tables; tenants=1 for users (12) & profiles (6), 0 for empty tables; reviews(google_review_id) unique survived. **Slice 3 applied to prod.**

### Fix applied during the run
Empty-table off-by-one in the verify: `distinct <> 1` failed on the empty `scheduled_posts`
(0 distinct is correct). Corrected to `distinct > 1` in `APPLY_SLICE_3_RUNBOOK.md` Section 2 and
`APPLY_SLICE_3_SIMPLE.md`. Note: `constrain_tenant_id.sql` has **no** verify block, so nothing to
patch there.

### Deferred (not blocking)
Migration-history adoption (baseline `.sql` + `migration repair`) — do later if a CLI+Docker
setup exists. Migration files are idempotent, so a future `db push` is safe meanwhile.
