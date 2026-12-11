# 310 — Weather from MET Norway, and Delete my account

**Date:** 2026-12-11
**Status:** drafted, **not sent**.
**Origin:**
- Nick, 2026-12-10: "use MET Norway" for every forecast (`docs/WEATHER_SWITCH_PLAN_2026-12.md`, step 6). OpenWeather's free plan gives 5 days, and Open-Meteo's free service is non-commercial; the app is paid from launch (31 Jan 2027).
- Both app stores require account deletion inside the app, and Google Play requires a web page for it. Design: `docs/ACCOUNT_DELETION_DESIGN_2026-12.md` (§14 is Task 2 below), with Nick's decisions 1, 3, 11, 12 and 13 of 10 Dec 2026.
- `NEXT_BATCH.md` items 5 and 7.

**Not in this prompt:**
- Past weather (ERA5, January).
- The phone (master builds it after this).
- The confirmation email (Resend is not working).
- RevenueCat.
- The marketing-site `/delete-account` page.
- `NEXT_BATCH` item 6, which waits on decisions.

**Credits are short: one pass.** No live testing with a test login; Claude probes the live site afterwards. Unit tests only.

**Files attached (already in the repo, pushed by master; do not ask for them):**
- `supabase/functions/_shared/metno.ts`: the MET Norway module, finished. It has no imports and runs in Deno as it is; its daily figures match master's reference on two recorded MET answers. **Copy it unchanged.**
- `supabase/functions/_shared/metno_cases.json`: those two recorded answers and master's daily figures.
- `lovable instructions/attachments/310/account_deletion_wording.md`: the exact screen wording for Task 2.

## Task 1 — Weather from MET Norway

MET's rules: they are in `metno.ts`, and every call goes through it.
- Use the User-Agent `METNO_USER_AGENT`; MET blocks generic ones.
- Round coordinates to 4 decimals.
- Cache each answer and honour `Expires`; revalidate with `If-Modified-Since`; never poll.
- Show the credit "Weather data from MET Norway" wherever a forecast is shown.
- Never call it Yr, and never use the Yr or NRK logos.

1. **Migration (additive, plus one named drop).**
   - Create `metno_cache`:
     - `key text primary key` (from `metnoKey(lat, lon)`)
     - `expires_at timestamptz not null`
     - `last_modified text`
     - `body jsonb not null`
     - `fetched_at timestamptz not null default now()`
   - RLS on, no policies; revoke all from PUBLIC, anon and authenticated; service_role may do everything.
   - **Drop `openweather_cache`** (you will be asked to approve it) once nothing reads it.
2. **`_shared/metno_fetch.ts`**: `getMet(admin, lat, lon): Promise<{raw, source: 'cache'|'live'|'stale'} | null>`.
   - Read the cache row. If `expires_at` is in the future, return it.
   - Otherwise fetch `metnoRequest(lat, lon, row?.last_modified)`, with a 10-second timeout.
     - **200:** store body, `Expires` (default now + 30 min) and `Last-Modified`.
     - **304:** keep the body and store the new `Expires`.
     - **Any other answer or a timeout:** return the cached body if it is under 24 hours old (`stale`), else `null`. Log the status.
   - No `.catch(() => null)`. MET is free, so there is no paid-call cap. Every caller already runs behind `requireUser`.
3. **`get-venue-advice` `fetchWeather`:**
   - **Days from today on:** from `forecastDays(raw, londonToday)`, mapped to the fields it builds today:
     - `temp_max_c`, `temp_min_c`, `temp_avg_c` (keep its (max + min) / 2);
     - `wind_mean_ms`, `wind_max_ms`, `wind_direction_deg`;
     - `pressure_hpa` = `Math.round(pressure_surface_hpa)`;
     - `precip_mm`, `cloud_cover_pct`;
     - `sunrise`/`sunset` stay as they are now.
   - **Days before today** (MATCH_V2's past week, for the pressure trend and past air means): keep the Open-Meteo call for those dates only. Mark it with the comment `// OPEN_METEO_PAST: until ERA5 (January)`.
   - **A date past MET's last day:** no weather, as now beyond the forecast. Never invented.
4. **`get-river-conditions`:** forecast rain ahead from MET (`precip_mm` per day, today on). The past 7 days' rain stays on Open-Meteo, marked the same way.
5. **`poll-session-weather` and `get-ai-advice-v2`:** current conditions from MET's first time step instead of OpenWeather (temperature, wind m/s, direction, cloud, pressure, rain next hour). Then delete `_shared/openweather.ts` and the `OPENWEATHER_API_KEY` reads.
6. **`get-weather-forecast`:** rework it so it serves any venue and the phone.
   - **Body:** `{venue_id}` or `{lat, lon}`, plus an optional `date`. The old `{venue, date}` by name still works for the four names it knows.
   - **Look-up:** read the venue's position from `venues_new`. A provisional `UR-` venue is visible only to its requester (296 rule).
   - **Answer:** `{credit: METNO_CREDIT, days: MetDay[], beyond_from: 'YYYY-MM-DD' | null}`.
   - **With a `date`:** also the old top-level fields for that day. Convert `windSpeed` from m/s to mph with the existing constant, and take `windDirection` from the day's degrees. If the date has no MET day, keep the 306 "beyond the forecast" body.
7. **PWA forecast screen:**
   - Show every day MET gives (about 9–10).
   - From the fourth day on, show the temperature as a range ("6–9°C") and add "Further ahead, forecasts are less certain."
   - Put the line "Weather data from MET Norway" under the forecast.
8. **Tests (Deno):**
   - `_shared/metno.test.ts` runs every case in `metno_cases.json`. `dailyFromMet(raw)` must give the expected dates; `temp_max_c`/`temp_min_c`/`wind_max_ms`/`gust_max_ms`/`hours_covered` must be equal to `temperature_2m_max`/`temperature_2m_min`/`wind_speed_10m_max`/`wind_gusts_10m_max`/`_hours_covered`. Means and sums must be within 0.1, and the direction within 1°.
   - A fake fetch proves 200 / 304 / 500-with-fresh-cache / 500-without-cache in `getMet`.

## Task 2 — Delete my account

From the design's §14, with decision 11 applied: no tick box, and the objection is a line of text. Section `2.3c` names the attached wording.

### 2.1 Migration (additive, except the named drops)

a. `fishing_sessions.shared_for_advice boolean NOT NULL DEFAULT true`. A BEFORE INSERT trigger sets
   it from `user_preferences.share_diary_for_advice` for the row's `user_id` (no row = true),
   whatever the incoming row says. A BEFORE UPDATE trigger keeps the old value for every caller,
   with one exception: a new function `set_sessions_unshared(p_user uuid, p_session_ids uuid[])`,
   SECURITY DEFINER, granted to service_role only, may change it from true to false (an upheld
   objection). "Service role" alone is not the test: the upload functions run as the service role
   too, and a client must not be able to flip the stamp by sending the column in an upload. Nothing
   changes it from false to true. Backfill: false for every session of a user whose setting is
   false today.
b. `diary_tombstones.user_id`: drop NOT NULL.
c. New table `account_deletions`: `deletion_id uuid primary key default gen_random_uuid()`,
   `user_hash text unique`, `deleted_at timestamptz not null default now()`,
   `source text not null check (source in ('app','web'))`,
   `kept_session_ids uuid[] not null default '{}'`, `sessions_deleted integer not null default 0`,
   `login_deleted_at timestamptz`. RLS on, no policies; revoke all from PUBLIC, anon,
   authenticated; service_role may select, insert, update.
d. **Drops (you will be asked to approve each):** the 11 tables `retired._bak_267_rod_index`,
   `_bak_267_species`, `_bak_269_home_summaries`, `_bak_270_summaries`, `_bak_276_session_owner`,
   `_bak_276_test_sessions`, `_bak_279_ids`, `_bak_279_session_summaries`, `_bak_279_sessions`,
   `_bak_279_session_trails`, `_bak_279_venue_stats`.
e. Function `public.delete_account(p_user uuid, p_source text, p_dry_run boolean,
   p_delete_shared boolean default false) returns jsonb`,
   SECURITY DEFINER, `search_path` public; execute revoked from PUBLIC, anon, authenticated;
   granted to service_role. One transaction:
   1. `pg_advisory_xact_lock(hashtextextended(p_user::text, 0))`, then
      `SELECT profile_id FROM user_profiles WHERE id = p_user FOR UPDATE` (the social tables key on
      `profile_id`, not on the user id).
   2. Kept list = ids of `fishing_sessions` with `user_id = p_user AND shared_for_advice`; empty
      when `p_delete_shared`. If `p_dry_run`, return `{sessions_kept, sessions_deleted}` as they
      would be with `p_delete_shared` false (the screen shows both counts) and stop.
   3. Upsert `account_deletions` on `user_hash =
      encode(sha256(convert_to(lower(p_user::text), 'UTF8')), 'hex')`; on conflict, append any new
      kept ids to the existing array and leave the rest.
   4. Cut links, keep rows: `venue_requests` (`user_id` NULL, `user_notes` NULL, `full_query` =
      `queried_name`); `fly_colour_requests.user_id` NULL; `content_reports.reporter_profile_id`
      NULL; `stocking_events.created_by` NULL for this user's `fishery_managers` rows;
      `fishery_managers.invited_by` NULL on other people's rows;
      `group_memberships.invited_by_profile_id` NULL on other people's rows;
      `user_profiles.angler_id` NULL on this user's row; `venue_email_searches.session_id`
      NULL for this user's sessions; `social_groups.created_by_profile_id` NULL where the group has
      another member, otherwise delete the group; `admin_access_log`: for rows with
      `angler_id = p_user`, set `angler_id` to the new `deletion_id` and `session_id` to NULL (the
      table stays insert-and-read only for every role; only this function changes it).
      Make a column nullable where one of these needs it, and say which in the response.
   5. Delete this user's rows, children first, explicitly: `share_links`, `fish_witnesses` (theirs,
      and those on their fish; then set `notable_fish.n_witnesses` by counting, for fish they had
      witnessed), `leaderboard_entries`, `verification_scores`, `notable_fish`,
      `notification_logs`, `card_reactions`, `card_replies`, `social_cards`, `group_memberships`,
      `user_blocks` (either side), `venue_affiliations`, `venue_outreach`, `user_queries`,
      `shared_reports`, `queries`, `session_summaries`, `angler_venue_stats`, `fishing_sessions`
      (events, rods, trail and weather log go with it), `rod_tree_migration`,
      `rod_tree_migration_log`, `angler_rigs`, `angler_lines`, `user_presets`, `user_rod_setups`,
      `user_venue_favourites`, `user_venue_history`, `user_venue_submissions`, `venue_preferences`,
      `ai_usage_daily`, `outbound_email_log`, `app_events`, `verification_codes`,
      `fishery_managers`, `angler_profiles` (delete where `user_id = p_user` and the row was
      made for this login; for any other row with that `user_id`, a passport or report angler's
      profile that was linked later, set `user_id` NULL and keep it: say in the response which
      `source` values you treated as which), `user_preferences`, `user_profiles`.
   6. `UPDATE diary_tombstones SET user_id = NULL WHERE user_id = p_user`.
   7. `recompute_venue_stats` for each venue the user had a session at.
   8. `UPDATE account_deletions SET user_hash = NULL, kept_session_ids = '{}' WHERE deleted_at <
      now() - interval '120 days'`.
   9. Return `{deletion_id, sessions_kept, sessions_deleted, deleted: {table: count}}`.
f. Add `account_deletions` to `ALLOWED_TABLES` in `admin-dump-diary` (order by `deleted_at`).
   Before it returns that table, it runs the step-8 clean-up, so the 120 days is kept nightly and
   not only when the next account is deleted.
g. One-off: remove every object in `diary-logs` whose top-level folder is not a user id (uploads
   from before 2026-06-06 sit under a folder named after the email address). Through the Storage
   API, at every level. Report the count.

### 2.2 Edge function `delete-account`

`requireUser` (190 pattern) before any logic; the user id comes only from the token. POST, body
`{confirm, password?, source, dry_run?, delete_shared?}`. In order:

1. 409 if the user's email is in `app_admins`, or the user is in `test_fixtures` with `kind =
   'user'` and `agent in ('claude','lovable')`. Nothing changed.
2. `dry_run: true`: call `delete_account(uid, source, true, false)`, return its counts. Stop.
3. 400 unless `confirm === "DELETE"` and `source` is `app` or `web`.
4. If the user has an email identity: `password` required; check it with `signInWithPassword` on a
   separate anon client; failure = 401 `{error: "wrong_password"}`. If the user has no email
   identity: accept.
5. Remove every object under `<uid>/` in the buckets `notable-fish`, `avatars`,
   `session-transcripts`, `diary-logs` through the Storage API, paging 1,000 at a time. **Walk
   every level:** `diary-logs` holds `<uid>/<session id>/<file>`, and a one-level list returns the
   session folders, not the files. Any error: 502 with the bucket name; stop.
6. `rpc("delete_account", {p_user: uid, p_source: source, p_dry_run: false, p_delete_shared:
   delete_shared === true})`. Error: 500; stop.
7. Step 5 again.
8. `auth.admin.deleteUser(uid)`; "user not found" is success. Then set `login_deleted_at = now()`
   on the tombstone.
9. 200 `{deleted: true, deletion_id, sessions_kept, sessions_deleted, files_removed: {bucket:
   count}}`.

Every 401 body says which it is: `{error: "wrong_password"}` or `{error: "not_signed_in"}`.

Log the step name and counts only: never an email, a user id or row contents. No
`.catch(() => null)`. No paid API call.

### 2.3 PWA

a. Settings → Account → "Delete account" (below sign-out, warning colour).
b. Public route `/delete-account`: signed out, show sign-in and return here; signed in, the same
   component.
c. The component: the summary from `dry_run`, worded exactly as `attachments/310/account_deletion_wording.md`
   with the counts filled in. **No tick box** (Nick's decision 11): the screen never sends `delete_shared`;
   the function keeps it for objections handled by email. Then a password field for email accounts, a field
   that must read DELETE, and the button "Delete my account for good", disabled until both are filled.
d. On 200: sign out, clear local storage, the offline queue and caches, and show the final text
   (attached file). On 401 `not_signed_in`: refresh the session; only if the sign-in server says the
   user no longer exists, treat as done; otherwise send the angler to sign in and start again. On
   502 or 500: "Your account has not been deleted. Some of your photos and logs may already have
   been removed. Try again." No answer: "We could not tell whether your account was deleted. Check
   your connection and try again."

### 2.4 Questions (answer in the response; do not test live)

1. Does an access token from the Google sign-in carry `amr` with a sign-in time? From a password
   sign-in?
2. Does `auth.admin.deleteUser` remove the user's rows in `auth.audit_log_entries`? If not, can the
   function delete them?
3. What backups of this database does Lovable Cloud keep, and for how long?
4. Which bucket does `session_events.photo_url` point at, and is the path under `<uid>/`?
5. Which columns in step 1e.4 had to be made nullable?
6. After `auth.admin.deleteUser`, does Storage still accept that user's unexpired access token for
   an upload to `<uid>/`? If yes, add to the function a sweep that empties any top-level folder,
   in the four buckets, whose name matches no user.
7. How does the trigger tell `set_sessions_unshared` from an upload that also runs as the service
   role?
8. Which `angler_profiles.source` values mark a row made for a login?

### 2.5 Tests for this task (unit tests only)

- Body parsing: missing or wrong `confirm`, bad `source`, `dry_run` → the right status, no call made.
- The refusal rule: admin email and the two fixture agents refuse; agent `sindri` and a plain user
  do not.
- The step order: storage, rpc, storage, login; an error at each step stops the later ones.
- The storage walk: a fake bucket with `<uid>/a.jpg` and `<uid>/<s>/app.log` ends empty.
- The stamp: an update as the user, and an upload carrying the column, both leave it unchanged;
  `set_sessions_unshared` turns true to false; nothing turns false to true.
- `delete_shared: true` gives an empty kept list.
- The hash: `encode(sha256(convert_to(lower(id), 'UTF8')), 'hex')` for
  `1ada04f4-c2d6-46b6-8e3b-5c6ca01c04e5` equals the SHA-256 hex of that lower-case string.
- A migration check block: `delete_account` is not executable by anon or authenticated;
  `account_deletions` is not readable by them.

## Verification (unit tests only; Claude probes live)

Tests 1.8 and 2.5, each with its result. Claude then probes the live site as the test accounts:
- forecast days for a venue, and the cache filling;
- the delete dry run;
- a delete of a throwaway account made for the probe;
- the 401, 409 and 400 rules.

## Response

Write `lovable instructions/responses/310_response.md`, kept short:
- files changed and the migration SQL;
- the eight answers in 2.4;
- for Task 1, which functions still call Open-Meteo for past days;
- test results;
- anything done differently from this prompt.

**Credits:** end the response with two lines: the credits this prompt used, and the credits remaining on the account ("not visible" if you cannot see them).
