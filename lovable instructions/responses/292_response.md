# 292 — response (applied 2026-12-09)

**Status:** applied to the database and the edge functions (live now). The screen changes are in the
preview and need **publish (Update)**. Until then the published screens still try to read
`test_fixtures`, are refused, and hide nothing themselves — harmless, because the database now does
the hiding; but their "is this a test session" question fails **open** (old code) until the update.

Migration: `drizzle/migrations/0041_test_fixtures_hidden_in_the_database.sql` (one transaction; its
last block is the checks in `supabase/tests/292_test_fixtures_hidden.sql`, so a failed check would
have rolled everything back).

## Task 1 — one admin list
- `public.app_admins(email text primary key, check email = lower(email))`, RLS on, no anon /
  authenticated grants, seeded `nick.dyne@gmail.com`.
- `public.is_admin()` as specified. EXECUTE: `authenticated`, `service_role` (revoked from PUBLIC, anon).
- **Chosen: one list.** `_shared/admin_auth.ts` no longer has `ADMIN_EMAILS`; its JWT path reads
  `app_admins` with the service role (a failed read admits nobody). `X-Admin-Secret` path unchanged.
  All 22 functions that import it were redeployed.

## Task 2
`is_hidden_test_venue(v text)` word for word. EXECUTE: anon, authenticated, service_role.

**Added (not in the prompt):** `is_hidden_test_venue_name(n text)` — same answer by venue name, for
`venue_station_map`, which has no `venue_id`. A policy cannot look the name up in `venues_new`
itself, because the caller's own read of `venues_new` already leaves hidden venues out.

## Task 3 — survey and policies
Every table or view that anon or authenticated can read, with a venue id / venue name column, was
counted for the four test ids and the four test names:

| table | test-venue rows | action |
|---|---|---|
| `venues_new` | 4 | policy replaced: `FOR SELECT TO anon, authenticated USING (NOT is_hidden_test_venue(venue_id))` |
| `venue_station_map` | 2 (Claude Test River → EA-4024, Lovable Test River → EA-E22351) | policy replaced: `USING (NOT is_hidden_test_venue_name(venue_name))` |

No rows, nothing changed: `angler_venue_stats`, `basic_advice`, `diary_as_reports`, `fishing_sessions`,
`leaderboard_entries`, `model_inputs_ready`, `notable_fish`, `prediction_params`, `queries`,
`query_cache`, `reference_data`, `report_*` (5), `report_weather_summary`, `reports_enriched`,
`session_summaries`, `session_venue_map`, `social_cards`, `source_venue_map`, `stillwater_*`, and the
remaining venue-keyed advice / river / weather / stats tables (full list: every public table with a
text column named like `%venue%`, `water`, `name`, `location`, `parent_id`). They will need the same
condition if master ever publishes test-venue rows into them (see "For Claude" 2).

**Also changed (not in the prompt, same leak):** `suggest_venues(q, lim)` is SECURITY DEFINER and
callable signed out, so it bypassed the new policy and would still have offered test venues by name.
It now has `AND NOT is_hidden_test_venue(v.venue_id)`.

No view reads `venues_new`. `current_user_managed_venue_ids()` only returns the caller's own managed
venues: left.

## Task 4
- Policy `authenticated read test_fixtures` dropped; all privileges on `test_fixtures` revoked from
  PUBLIC, anon, authenticated.
- `my_test_status()` → `{is_test_login, agent, test_venue_ids}`; EXECUTE authenticated + service_role only.
- `src/lib/testFixtures.ts` rewritten: `loadTestStatus(userId)` (the RPC), `isTestSession(status, venueId)`,
  `isTestSessionFor(userId, venueId)` which returns **true when the call fails**. `hiddenVenueIds`,
  `withoutHidden`, `hiddenTestVenueIds`, `loadTestFixtures` removed from the client and from
  `MapPage`, `VenueSearch` (3 places), `OnboardingWizard`, `VenuePickerOverlay`, `DiaryNew`;
  `DiaryNew` and `diaryService` use `isTestSessionFor`.
- Edge functions: no change (service role).

## Verify
1. `select * from test_fixtures`: signed out → 401 `42501 permission denied`; Lovable login → 403
   `42501 permission denied` (PostgREST uses 403 when signed in). As `fishtest_ci` → permission
   denied **in the database check** (see note). PASS
2. `venues_new` for the four ids: signed out → `[]` (and `CS-TEST-01..` still returned; signed-out
   total = all − 4); real non-fixture user → none, `is_hidden_test_venue` true; `fishtest_ci` → the two
   Claude; Lovable login → the two Lovable (also by live REST); Sindri → none; owner → all four
   (database check with the owner's email in mixed case, **and** in the browser signed in as the
   owner: the venue picker shows Lovable Test Stillwater and Claude Test Stillwater). PASS
3. `my_test_status()`: `fishtest_ci` → true / claude / two Claude venues; Lovable (live) →
   `{"agent":"lovable","is_test_login":true,"test_venue_ids":["LOVABLE-TEST-RV","LOVABLE-TEST-SW"]}`;
   Sindri → true / sindri / `[]`; owner → false / null / all four; signed out → 401 permission denied. PASS
4. `venue_station_map` signed out → no test rows (live); Claude sees 1, Lovable 1 (live), owner 2.
   `suggest_venues('Lovable Test River')` signed out → no test venue. PASS
5. Lovable login, Lovable Test River, one catch, ended: `upload-diary-sessions` / `upload-diary-events`
   → inserted 1 each; `compute-session-summary` → `total_fish 1, test_session true`; no
   `angler_venue_stats` / `venue_stats` row for any fixture. Purged (`session_summaries 1,
   fishing_sessions 1`). Done through the upload functions, not by tapping through the screens. PASS
6. md5 of `angler_venue_stats` (8 rows) and `venue_stats` (7 rows) identical before and after;
   40 sessions / 28 summaries unchanged. PASS
7. Scan re-run: the `test_fixtures` finding is gone; 8 findings, all info. PASS

Also: `admin-purge-test-data` with the Lovable login's JWT → 403 "Not an admin"; with the secret → 200.
Full `venues_new` list as a signed-in user: 0.2 s. 144/144 tests; build OK.

**Note on `fishtest_ci`:** I have no password for it, so its cases, the real-user case and the
owner's REST case ran inside the migration as `SET LOCAL ROLE authenticated` with that user's JWT
claims — the same policies, not a real sign-in. Claude's tour should confirm by signing in.

## For Claude
1. The JWT admin path of an admin function was not exercised with a real owner token (only refusal
   of a non-admin and the secret path). The owner session I may use is read-only.
2. Service-role readers answer by id for anyone who already knows a test venue id
   (`get-venue-advice`, `get-river-conditions`, …) — as the prompt says, not changed. And any table
   master later fills with test-venue rows needs the same policy condition.
3. `suggest_venues` is called by `get-venue-advice` / `get-ai-advice-v2` with the service role, so
   "did you mean" never offers a test venue, even to its own test login.
4. Adding an admin is now one row in `app_admins` (service role; not in `admin-upsert`'s allowed tables).

## Rollback
As in the prompt, plus: restore `"Public read venue_station_map"` `USING (true)`, drop
`is_hidden_test_venue_name`, and remove the added line from `suggest_venues`.
