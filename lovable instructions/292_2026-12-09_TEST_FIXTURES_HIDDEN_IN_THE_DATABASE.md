# 292 — test venues hidden by the database, not the screens; the owner sees them all

**Date:** 2026-12-09
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it, it is
**published (Update)**, and the checks under "Verify" pass.
**Origin:** Lovable's security scan, 2026-12-09, finding `lov_db_rls_tautology_permissive_v1_a0df4115a7686361`
(error): `test_fixtures` policy `authenticated read test_fixtures` is `USING (true)`, so any signed-in
user reads all 8 rows (test login ids, notes, test venue ids). And the hiding from 271/273 lives only in
the screens (`src/lib/testFixtures.ts`, which reads the whole table in the browser and **fails open**: if
the read fails, nothing is hidden), while the venues themselves sit in `venues_new`, readable by anyone.
From 291 on, Sindri's Icelandic lake and river will be test venues until the Iceland pilot launches, so
their ids and rows must not be readable by other users.

Also carries the owner's 2026-12-09 rule that reached 291 too late: **an admin sees every test venue
of every agent.**

This prompt drops two policies and revokes one grant (Tasks 3 and 4); Lovable will ask before running them.

**Not the fix the scan suggested.** A function that returns "the venue ids hidden from you" still
hands every signed-in user those ids. The rows must be filtered by the database, so nobody is ever
sent an id they may not see.

## Task 1 — one admin list, readable by SQL

The admins are the emails in `ADMIN_EMAILS` in `supabase/functions/_shared/admin_auth.ts` (today only
the owner). SQL needs the same answer. Create:

- `public.app_admins (email text PRIMARY KEY)`, RLS on, **no** grants to `anon` or `authenticated`;
  seeded from `ADMIN_EMAILS`;
- `public.is_admin() RETURNS boolean` — `SECURITY DEFINER`, `STABLE`, `SET search_path = public`:
  true when `lower(auth.jwt() ->> 'email')` is in `app_admins`. Grant `EXECUTE` to `authenticated`.

Then make `admin_auth.ts`'s JWT path read `app_admins` (service role) instead of its constant, so
there is **one** list. Keep the `X-Admin-Secret` path as it is. If you would rather keep the constant,
add a test that fails when the two lists differ, and say which you chose.

## Task 2 — who may see a test venue

```sql
-- 292: true when the caller may NOT see this venue (it is a test venue that is not theirs).
CREATE OR REPLACE FUNCTION public.is_hidden_test_venue(v text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'venue' AND f.id = v)
     AND NOT public.is_admin()
     AND NOT EXISTS (
       SELECT 1 FROM test_fixtures fv JOIN test_fixtures fu
         ON fu.kind = 'user' AND fu.id = auth.uid()::text AND fu.agent = fv.agent
        WHERE fv.kind = 'venue' AND fv.id = v);
$$;
```

Grant `EXECUTE` to `anon` and `authenticated` (it answers only about the caller and returns a boolean).

## Task 3 — `venues_new` filters itself

Replace `"Public read venues_new"` (`USING (true)`) with
`FOR SELECT TO anon, authenticated USING (NOT public.is_hidden_test_venue(venue_id))`.

Before you change it, **list every other table anon or authenticated can read that has a
`venue_id` (or venue name) column and holds at least one row for a test venue** (e.g.
`venue_station_map`, `venue_slices`, weather, stats). Report the table and row counts. Give each one
the same `NOT public.is_hidden_test_venue(venue_id)` condition in its read policy. Tables with no
test-venue rows: list them, change nothing.

Service-role readers (edge functions, `publish-table`, `admin-dump-diary`) are not affected.

## Task 4 — `test_fixtures` closed

- Drop the policy `authenticated read test_fixtures` and `REVOKE SELECT ON public.test_fixtures FROM authenticated`.
  After this only the service role and the two `SECURITY DEFINER` functions read it.
- New `public.my_test_status() RETURNS jsonb` — `SECURITY DEFINER`, `STABLE`, `authenticated` only:
  `{ "is_test_login": bool, "agent": text|null, "test_venue_ids": [...] }`, where `test_venue_ids` are
  **only the test venues this caller may see** (their agent's; all of them for an admin; none for a real
  user). It never returns another user's id.
- `src/lib/testFixtures.ts`: call `my_test_status()` instead of reading the table. The screens no longer
  hide anything themselves (the database already did); drop `hiddenVenueIds` / `withoutHidden` from the
  five venue lists and `DiaryNew.tsx`. `isTestSession` becomes: the caller is a test login, or the venue
  is in their `test_venue_ids`. If the call fails, treat the session as a test session (never let a
  failed read add a test session to shared figures); hiding no longer depends on the client at all.

Edge functions that decide test sessions (`compute-session-summary`, `compute-angler-stats`,
`admin-purge-test-data`, …) read `test_fixtures` with the service role: no change.

## Verify

Run each as the account named. Use `fishtest_ci` (Claude) and your own Lovable login. **Do not sign in
as Sindri** (`d7a2e562-…`): it is his account.

1. Signed in as `fishtest_ci`: `select * from test_fixtures` → permission denied (not an empty list).
   Signed out: the same.
2. `venues_new` by REST, `venue_id=in.(CLAUDE-TEST-SW,CLAUDE-TEST-RV,LOVABLE-TEST-SW,LOVABLE-TEST-RV)` (not `like.*TEST*`: that also matches the real River Test beats, `CS-TEST-*`):
   - signed out → 0 rows;
   - (every test login is a fixture, so "a real user" is covered by the signed-out case and by
     `is_hidden_test_venue` returning true for a non-fixture, non-admin uid in a unit test);
   - `fishtest_ci` → `CLAUDE-TEST-SW`, `CLAUDE-TEST-RV` only;
   - the Lovable login → `LOVABLE-TEST-SW`, `LOVABLE-TEST-RV` only;
   - the owner (admin) → all four. If you cannot sign in as the owner, call `is_hidden_test_venue`
     with a JWT for the owner's email if you have one; otherwise say it is untested.
3. `my_test_status()` as `fishtest_ci` → `is_test_login true`, agent `claude`, the two Claude venues;
   as the Lovable login → the two Lovable venues; signed out → 401/permission denied.
4. Each table found in Task 3 returns no test-venue rows to a signed-out caller.
5. As the Lovable login, log a session with one catch at Lovable Test River and end it: no
   `angler_venue_stats` / `venue_stats` row (271 still holds). Then `admin-purge-test-data`
   `{"agent":"lovable","dry_run":false}`.
6. The owner's sessions, summaries and figures unchanged (md5 of `angler_venue_stats` and `venue_stats`
   as in 291).
7. Re-run the security scan: the `test_fixtures` finding is gone and no new finding is above "info".

## Rollback

Restore `"Public read venues_new"` `USING (true)` and any Task 3 policies to their previous text;
re-grant `SELECT` on `test_fixtures` to `authenticated` and restore its `USING (true)` policy; put
`hiddenVenueIds` back in the screens; drop `my_test_status`, `is_hidden_test_venue`, `is_admin`,
`app_admins`; revert `admin_auth.ts` to its constant.

## Master side (not for Lovable)

`Database/test_fixtures.py` reads the list through `admin-dump-diary` (service role): unaffected.
After this is live, Claude Code re-runs `scripts/tools/pwa_e2e_tour.py` as `fishtest_ci` and
`python Database/test_fixtures.py`, and checks a signed-out REST read of `venues_new` returns no
fixture venue rows (the four ids above; the real `CS-TEST-*` River Test beats must still be there).
