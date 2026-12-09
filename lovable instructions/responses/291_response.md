# 291 — response (Sindri test login)

**Applied 2026-12-09 ~12:15 UTC.** Nothing in `src` changes behaviour (one type widened); publishing is not needed for the checks below.

## What was done

- **Task 1.** Migration `0040_sindri_test_login.sql`: dropped `test_fixtures_agent_check` (that was the 0021 name) and re-added it as `CHECK (agent IN ('claude','lovable','sindri'))`. `'sindri'` added to `AGENTS` in `admin-purge-test-data/body.ts` and to `FixtureAgent` in `src/lib/testFixtures.ts`.
- **Task 2.** Same migration inserts `('user','d7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1','Sindri test login','sindri')`. The sign-up trigger had already made the `user_profiles` row with display name "Sindri (test)"; the migration's display-name UPDATE matched nothing. The auth user was not created, confirmed, changed or signed into.
- **Task 3.** `"test_fixtures"` added to `ALLOWED_TABLES` in `admin-upsert`, with the rules in the new `admin-upsert/fixtures_guard.ts` (pure, tested):
  - every upserted row must have `kind = 'venue'` and a non-empty text `id`, else 400; the conflict target is always `kind,id` for this table (a caller's `on_conflict` is ignored);
  - `delete_ids` are text ids here (the UUID/integer rule is skipped for this table only); the function first reads the named rows, answers 400 and deletes nothing if any is not a venue, then deletes with `kind = 'venue'`;
  - `delete_where_not_null` on `test_fixtures` is 400 (**not in the prompt**: it would have deleted the user fixtures too).
- Both functions deployed.

## Verify

1. `test_fixtures`: 8 rows — claude 2 users + 2 venues, lovable 1 user + 2 venues, sindri 1 user. A venue row with `agent = 'owner'` through `admin-upsert` → 400 `violates check constraint "test_fixtures_agent_check"`. PASS
2. `admin-purge-test-data` `{"agent":"sindri"}` → 200, `dry_run: true`, every count 0. `{"agent":"owner"}` → 400. No secret → 401, wrong secret → 401. PASS
3. `admin-upsert` on `test_fixtures`: venue `SINDRI-PROBE` / sindri → 200 `upserted 1`; `kind 'user'` row → 400; `delete_ids` naming Sindri's user id → 400, `deleted 0`; a mixed list (`SINDRI-PROBE` + the Lovable user id) → 400, nothing deleted; `delete_ids ["SINDRI-PROBE"]` → 200 `deleted 1`; no secret → 401. Table back at 8 rows. PASS
4. `user_profiles` for `d7a2e562-…`: display name "Sindri (test)". There is no admin flag on profiles; admin is the owner's email only, and this account's email is not it. PASS
5. Venue search (new-session venue list, preview, term "Test"): as the owner (read-only) none of the four test venues show; as the Lovable login only Lovable Test Stillwater and Lovable Test River show. **Not run as `fishtest_ci`** (no password here); its fixture rows are unchanged and the rule is covered by the unit tests.
6. Owner's figures: md5 of all `angler_venue_stats` and all `venue_stats` rows identical before and after; owner sessions 39, summaries 28, events 163, unchanged. PASS

Tests: 5 new in `src/lib/fixturesGuard.test.ts`; 142/142 pass.

## For master

- `delete_ids` for `test_fixtures` takes the venue ids as strings, e.g. `{"table":"test_fixtures","delete_ids":["IS-LAKE-1"]}`.
- An upsert needs all four fields in the row (`kind`, `id`, `note`, `agent`); `agent` outside the three values is a 400 from the CHECK.
- The owner's permission "Execute backward incompatible database migrations" is still open; setting it back to "Never allow" is the owner's step.
