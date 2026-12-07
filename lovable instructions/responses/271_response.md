# 271 — response: a hidden test venue, and test runs leave nothing in real figures

**Applied:** 2026-12-07, 23:24–23:31 UTC. Migration `drizzle/migrations/0018_test_fixtures_and_tour_venue.sql`.
Seven functions deployed. Client changes are in the preview; **the published site needs Update** for Task 4.

## Task 1 — four leftover rows deleted (owner's decision)

`user_venue_history`, user `43928498-a5f6-486c-a6ad-3e0b958d505d`, `advice`, `AW-GRAFHAM`:

| id | created_at (UTC) |
|---|---|
| `66aaefe2-3cb3-47b7-983e-883555b9e919` | 2026-12-07 21:19:32 |
| `1f8484f1-789a-40fe-a7c1-8320a4624168` | 2026-12-07 21:19:44 |
| `c9c593d9-f399-44b3-af2a-88aa7136def3` | 2026-12-07 21:20:06 |
| `1d759a53-41d5-4ba6-8f01-7f1a4514a9a6` | 2026-12-07 21:20:11 |

Checked after: 0 of the four remain.

## Task 2 — `test_fixtures` and the venue

Applied as written, with two differences:

1. **Grants added.** The prompt's SQL had no `GRANT`; without one the Data API refuses even signed-in reads.
   The migration runs `REVOKE ALL … FROM PUBLIC, anon, authenticated`, then `GRANT SELECT … TO authenticated`
   and `GRANT ALL … TO service_role`. Policy as written (`authenticated` SELECT, `USING (true)`).
2. **Venue row** copied from `AW-GRAFHAM`: `level`, `water_type_id` (2), `region_id` (6), `country`,
   season months (1–12), `acreage` (1570), `stillwater_size_class` (large), `archetype` (large_reservoir)
   and the five ticket flags. Not copied: names, ids, contact details, URLs, address, postcode, county (NULL),
   aliases, crawl/enrichment fields. `search_text` is `tour test water test fixture large reservoir`
   (no "grafham"), `display_context` `Test fixture — Large Reservoir`, `source` `test_fixture`,
   `has_reports/has_passport/has_diary` false, `session_count` 0.

**The prompt's distance claim is not true.** 52.4500, -0.5500 is **4.8 km from Elinor Trout Fishery
(`ONB-ELINOR`)**; the next are Grafham 23.8 km, Rutland 24.5 km, Pitsford 24.7 km. I kept the coordinates
as given, because nothing in the PWA or the functions matches a session to a venue by GPS (the match is by
name: `session_venue_map`, then `venues_new.name`). If master matches by position, move the point.

## Task 3 — writers changed

New `supabase/functions/_shared/test_fixtures.ts`: `fixturesFromRows`, `isTestSession(fixtures, userId, venueId)`
(user is a fixture **or** venue is a fixture), `loadTestFixtures(supabase)` (one `select kind, id`; throws if the
read fails, so a test run never slips through).

| Function | Change |
|---|---|
| `compute-session-summary` | Still upserts the session's `session_summaries` row. For a test session it then returns `{ success, summary_id, weather_periods, total_fish, test_session: true }` and runs neither inline stats function. `computeVenueStatsInline` also returns at once for a fixture venue and leaves fixture users' summaries and `angler_venue_stats` rows out of the venue's counts and means |
| `compute-angler-stats` | Fixture user or fixture venue → 200 `{ success: true, test_fixture: true, total_sessions: 0, … }`, nothing read or written |
| `compute-venue-stats` | Fixture venue → 200 `{ success: true, test_fixture: true }`, nothing written. Otherwise fixture users' summaries and angler rows are left out |
| `batch-recompute` | Same venue-stats filter; a test session's pair and venue are not added to the cascade. **Also removed its `home_venue_id` fallback**, which 269 removed from `compute-session-summary` but which was still here and would have put Home sessions back on the home water at the next batch run |
| `on-session-logged` | Test session → 200 `{ action: "test_session_skipped", welcome_back: false }` before any profile or `venue_affiliations` write |
| `generate-venue-cards` | Selects `user_id, venue_id` too and drops test sessions before grouping |
| `submit-notable-fish` | No `leaderboard_entries` insert for a test session. The `notable_fish` row itself is still written (it is the user's own fish) |

Client-side writers found and changed:

- `src/pages/DiaryNew.tsx`: for a test session, neither `on-session-logged` nor **`find-venue-email`** is invoked.
  The second was not in the prompt: the venue has no `contact_email`, so every tour would have started an
  email search for it and written `venue_email_searches`.
- `src/services/diaryService.ts` (end session): no auto-favourite for a test session; the user's own
  `user_venue_history` row is still written.

Other writers of shared figures found, **not changed**:

- `src/components/social/ShareSessionDialog.tsx` writes `social_cards` only when the user shares; the tour does not.
- `lapse-affiliations` only lapses existing rows.
- `backfill-session-summaries` calls `compute-session-summary`, so it is covered.
- `get-ai-advice-v2` **reads** `session_summaries` and `angler_venue_stats`; a fixture user's summary at a
  real venue (an old-style tour at Grafham) could still feed advice there. Out of scope (advice functions).
- `suggest_venues` (the 422 "did you mean" in `get-venue-advice`) can return "Tour Test Water" for a
  near-miss such as "Tour Tst Water". Out of scope (advice functions).
- **Leftover:** `venue_affiliations` has one row for a test account's profile (`834be8f9-…`) at `AW-GRAFHAM`.
  Not deleted; say if it should go.

## Task 4 — hidden from everyone else

New `src/lib/testFixtures.ts` (`loadTestFixtures` cached per page load, `hiddenVenueIds`, `withoutHidden`,
`isTestSession`, `hiddenTestVenueIds`). Applied in:

- `VenueSearch.tsx`: search results, favourites, recents (near-me filters those lists).
- `DiaryNew.tsx` venue list and `VenuePickerOverlay.tsx` (in-session venue switch); both now select `venue_id`.
- `MapPage.tsx` pins and `OnboardingWizard.tsx` home-water search (not named in the prompt; a pin in a field
  or an onboarding hit would have shown the venue).

The hiding is in the client: the server still returns the row to any signed-in user (and to visitors through
`venues_new`'s public read), so the published site hides it only after **Update**. If the fixtures cannot be
read, nothing is hidden and search keeps working.

## Tests

`src/lib/testFixtures.test.ts` (4): fixture user at any venue; anyone at the fixture venue; real user at a real
venue; search hides the venue from the owner and a signed-out user, shows it to `fishtest_ci`. The first three
import the deployed `_shared/test_fixtures.ts`. Whole suite: 74/74. Build OK.

## Verify

1. **Done.** Three rows; RLS on. Privileges: anon none; authenticated SELECT only; service_role all.
   Anon REST read and insert → `42501 permission denied`.
2. **Owner half done (preview, signed in as the owner, 23:30 UTC).** New-session picker: "Grafham" finds
   Grafham Water, "Tour" finds nothing. Advice search: "Tour Test" → the server returned `TEST-TOUR`, the list
   did not show it; "test" → 11 rows from the server including `TEST-TOUR`, River Test shown, Tour Test Water not.
   **`fishtest_ci` half not run** (I have no sign-in for it): master's tour.
3. **Not run** (master's tour). Checked directly instead, with the owner's token:
   `compute-angler-stats` for `fishtest_ci` @ `AW-GRAFHAM` and for the owner @ `TEST-TOUR` → `test_fixture`;
   `compute-venue-stats` `TEST-TOUR` → `test_fixture`; `on-session-logged` owner @ `TEST-TOUR` →
   `test_session_skipped`. After: 0 `angler_venue_stats` rows for either test account or `TEST-TOUR`,
   0 `venue_stats`, 0 `venue_affiliations` for `TEST-TOUR`. `compute-session-summary` on a test session was
   **not** exercised (needs a session).
4. **Partly.** No real session was ended. `compute-angler-stats` owner @ `AW-GRAFHAM` → 20 sessions, catch
   rate 0.85; `compute-venue-stats` `AW-GRAFHAM` → 21 sessions, 2 anglers, 0.85, unchanged. Owner's row: 20 / 17.
   No credentials → 401 on all three probed functions.

## Rollback

As in the prompt. Functions to revert and redeploy: the seven above plus `_shared/test_fixtures.ts`.
