# 252 — `publish-table`: one safe way for master to publish a table, deletes included

## Checklist
- [x] Migration filename: `drizzle/migrations/0005_publish_table.sql`. Applied without edits, first attempt, no platform error. `diff` against the ```sql block extracted from the prompt: identical. One byte-level difference: the uploaded prompt has CRLF line endings, the migration file has LF.
- [x] `sync_targets`, `sync_runs`, `sync_staging` exist with RLS on and 0 policies each (read back from `pg_class` / `pg_policies`).
- [x] `sync_register`, `sync_begin`, `sync_stage`, `sync_finish` exist; `has_function_privilege` is false for `anon` and `authenticated`, true for `service_role`, on all four.
- [x] `publish-table` deployed (source sha256 `b445be4f0d443b2455030581bdbe6c2bf91bf412c011371e3bd842d66021c870`); `requireAdmin(req)` is the first thing after `OPTIONS`, before the body is read; `[functions.publish-table] verify_jwt = false` added to `supabase/config.toml`.
- [x] Probes run after deploy: no creds → 401 `Missing admin credentials (X-Admin-Secret or Bearer token)`; anon key → 401 `Invalid Bearer token`; wrong `X-Admin-Secret` → 401 `Invalid admin secret`.
- [x] No other function, table, policy or page changed. Files touched: the migration + its Drizzle journal/snapshot, `supabase/functions/publish-table/index.ts` (new), `supabase/config.toml` (one block appended), `src/integrations/supabase/types.ts` (auto-regenerated), the prompt copy and this log.
- [x] Response log written (this file).

## Extra probes (prompt "Verify" step 2)
- Anon `rpc/sync_begin` → 401, `42501 permission denied for function sync_begin`.
- Anon `rpc/sync_finish` → 401, `42501 permission denied for function sync_finish`.
- Anon read of `sync_runs`, `sync_staging`, `sync_targets` → HTTP 200 `[]` (no rows).

## Note: anon/authenticated hold table privileges on the three sync tables
`has_table_privilege` reports SELECT and INSERT as true for `anon` and `authenticated` on all three tables. The migration grants nothing to them; the privileges come from this project's default privileges on `public`. RLS is on with no policies, so they see and write nothing: anon read → `[]`, anon insert into `sync_targets` → 401 `42501 new row violates row-level security policy`. The SQL was left exactly as given. If master wants the privileges gone as well, that is one extra statement in a follow-up prompt: `revoke all on public.sync_targets, public.sync_runs, public.sync_staging from anon, authenticated;`

## `publish-table` as built
- Order: `OPTIONS` → `requireAdmin` → `content-length` > 8 MB → 413 → `req.json()` → field validation (Zod) → service-role client (`requireEnv`, no fallbacks) → action.
- 400: body not JSON, unknown `action`, `table` not matching `^[a-z_][a-z0-9_]*$`, `run_id` not a UUID, `rows` not an array of 1–1000 objects, `op` / `mode` outside their values, `expected` not an integer ≥ 0, `key` not a non-empty string array, `allow_delete` not a bool, `scope` not an object or null.
- `register` requires `allow_delete` and `scope` to be present (`scope` may be `null`); `finish` defaults `allow_mass_delete` to false.
- RPC error → 422 `{ "error": "<Postgres message>" }`. `finish` returning `{"status":"aborted",…}` → 200 as is. A failed `status` read or anything else → 500 `{ "error": "publish failed" }`, detail in `console.error`.
- No `.catch(() => null)`, no empty `catch {}` (the JSON-parse catch logs a `console.warn` and returns 400).
- The 8 MB check reads the `content-length` header only; a request without that header is not size-checked here.

## Not verified by Lovable
- No call with valid admin credentials was made, so none of `register` / `begin` / `stage` / `finish` / `status` has been exercised end to end, and no 400 / 413 / 422 response was observed live (the gate answers first).
- None of the behaviour checks under "Verify" step 3 were run on this database. No `sync_probe` table was created.
