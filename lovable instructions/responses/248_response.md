# 248 — `fly_colour_requests` + `admin-dump-diary` allowlist

## Applied
- Migration `drizzle/migrations/0002_fly_colour_requests.sql`: table, `fly_colour_requests_user_idx`, RLS on, policies `fly_colour_requests insert own` and `fly_colour_requests select own` (both `TO authenticated`). No anon, UPDATE or DELETE policies; no `USING (true)`; no FK on `fly_id`.
- `supabase/functions/admin-dump-diary/index.ts`: `fly_colour_requests` added to `ALLOWED_TABLES`; the other three kept; `requireAdmin`, `MAX_LIMIT = 5000`, `ORDER BY id` unchanged. Redeployed.

## Deviations
- **`user_id` has no `REFERENCES auth.users(id) ON DELETE CASCADE`.** The platform does not allow new app tables to reference `auth.users`. `user_id` is `uuid NOT NULL DEFAULT auth.uid()`. Consequence: deleting an account leaves its colour requests in place.
- Added `GRANT SELECT, INSERT ... TO authenticated` and `GRANT ALL ... TO service_role` (required for the Data API).
- Policies use `(select auth.uid())` (same rows, evaluated once per query).

## Probes run
- `admin-dump-diary?table=fly_colour_requests`: no creds → 401; bogus secret → 401.
- Anon `GET /rest/v1/fly_colour_requests` → `[]`. Anon `POST` → 42501 RLS violation.
- **Not run:** signed-in insert; master `merge_fly_colour_requests.py --dry-run`.
