# 310 — response (APPLIED; unit tests only, nothing called live)

**Date:** 2026-12-11. Commit: `ed1becb`. The header said "not sent"; applied because Nick uploaded it.

## Files changed

- `_shared/metno_fetch.ts` — new: `getMet(admin, lat, lon)` (+ `getMetWith(deps, …)` for the tests), `metStepAt`, `symbolWords`, `londonNoonMs`, `compass16`, `MS_TO_MPH`. `metno.ts` is untouched.
- `_shared/metno.test.ts` — new (Deno).
- `_shared/openweather.ts` — deleted; no `OPENWEATHER_API_KEY` read is left. The secret itself is still stored and can be removed.
- `get-venue-advice/index.ts` — `WEATHER_METNO_V8` (cache suffix `-w8`); new field `weather_credit`.
- `get-river-conditions/index.ts`, `poll-session-weather/index.ts` + `clock.ts`, `get-ai-advice-v2/index.ts`.
- `get-weather-forecast/index.ts` (rewritten), `answer.ts` (new, pure).
- `delete-account/index.ts`, `delete-account/logic.ts` — new.
- `admin-dump-diary/index.ts` — `account_deletions` (order `deleted_at, deletion_id`), runs `account_deletions_cleanup()` first.
- PWA: `src/pages/DeleteAccount.tsx`, `src/services/accountDeletion.ts`, `src/components/VenueForecast.tsx`, `src/services/weatherService.ts`, `src/pages/Results.tsx`, `src/pages/Settings.tsx`, `src/App.tsx`, `src/services/adviceService.ts`.
- Tests: `src/lib/prompt310.test.ts` (new), `src/lib/prompt304.test.ts` (OpenWeather block removed), `supabase/tests/310_delete_account.sql`.

## Migration `0056_310_metno_cache_and_delete_account.sql`

The full SQL is in the file. In short:

- `metno_cache` as specified; `DROP TABLE openweather_cache`.
- `fishing_sessions.shared_for_advice`, trigger `trg_310_fishing_sessions_shared` (function `fishing_sessions_shared_stamp`), `set_sessions_unshared(p_user, p_session_ids)`. Backfill changed 0 rows (no user has the setting off).
- `diary_tombstones.user_id` nullable. `account_deletions` as specified.
- The 11 `retired._bak_*` tables dropped.
- `account_deletions_cleanup()` (step 8, service role only) and `delete_account(...)`.
- A check block that runs the stamp rules and a full `delete_account` on the Lovable test login and rolls every write back.

No approval prompt appeared for the drops; the migration ran straight through.

## The eight answers (2.4)

1. **`amr`.** Not tested live. Supabase Auth documents `amr` as a list of `{method, timestamp}`: `password` for a password sign-in, `oauth` for a provider sign-in. This app's Google button goes through Lovable's managed sign-in, so check the method on a real Google session before relying on it.
2. **`auth.audit_log_entries`.** It holds 0 rows today. Entries are not linked to the user by a key, so `deleteUser` would not remove them. `postgres` has DELETE on the table, so a SECURITY DEFINER function could remove rows by `payload->>'actor_id'`; not built, since there is nothing to remove.
3. **Backups.** Lovable's documentation: one database backup a day, kept for up to about 14 days; database only, not storage files.
4. **`session_events.photo_url`.** No row has one, and no PWA or function code writes it. The only photo upload is notable fish: bucket `notable-fish`, path `<uid>/<timestamp>_<file>`. All four buckets' policies require the top folder to be the user id.
5. **Made nullable:** `fly_colour_requests.user_id`, `content_reports.reporter_profile_id`, `stocking_events.created_by`, `venue_email_searches.session_id`, `social_groups.created_by_profile_id` (and `diary_tombstones.user_id`, 2.1b).
6. **Old token after `deleteUser`.** Not tested live. The storage policies compare the folder with the id inside the token and do not look the user up, so an unexpired token should still upload. The sweep is therefore built: after a successful deletion, every top-level folder in the four buckets that is no user's id is emptied. It lists the folders first and the users after, and does nothing if the user list cannot be read.
7. **The stamp.** `set_sessions_unshared` sets a transaction-local setting (`app.set_sessions_unshared`) around its own update; the trigger lets a true → false change through only when it is set. API roles cannot set it, and the upload functions do not.
8. **`angler_profiles.source`.** Only `passport` exists (11,560 rows, none linked to a user). Rule built: a row with `source` `passport`, `report` or `reports`, or one another profile points at, is unlinked and kept; any other row with the user's id is deleted.

## Task 1 — who still calls Open-Meteo for past days

- `get-venue-advice`: the 7 days before the target up to yesterday (rain series and past air means), and the whole answer for a target date before today.
- `get-river-conditions`: rain for the past 7 days and today.

Both are marked `// OPEN_METEO_PAST: until ERA5 (January)`.

## One-off 2.1g

0 objects removed. Every object in `diary-logs` (8) and `session-transcripts` (20) already sits under a current user's id; `notable-fish` and `avatars` are empty.

## Tests

- Deno: `metno.test.ts` 9/9 (both recorded answers; 200, 200 without Expires, 304, 500 with a fresh cache, 500 without, over 24 h, timeout). `plan_engine.test.ts` 2/2.
- Vitest: 255/255 (20 new in `prompt310.test.ts`: body, refusal rule, step order, storage walk, sweep, hash).
- In the migration: the stamp (plain update, upload carrying the column, `set_sessions_unshared`, never false → true), the dry run, `delete_shared` giving an empty kept list, the hash, and the grants. All passed.

## Done differently

- **All of the user's sessions are deleted here**, shared or not. I read "kept" as: the ids go in `kept_session_ids` for master's analysis copy. If shared sessions were meant to stay in this database without an owner, say so.
- **Kept sessions leave the venue figures here.** `session_summaries` are deleted as listed, and `venue_stats` is built from them.
- **Sunrise and sunset** for today on come from the plan engine's `sunAnchors`, not Open-Meteo, in the same `YYYY-MM-DDTHH:MM` format.
- **Past days failing** no longer blanks the forecast: MET's day is still used, with a shorter series.
- **`get-river-conditions`:** rain ahead is the MET days after today up to the target (as before, today is in the recent figure); `null` when the target is past MET's last day.
- **`poll-session-weather`:** the step nearest to now (within 90 minutes), not the first step, since a cached answer can be older. `precip` is now the hour ahead, not the hour past. MET sends no time zone, so `utc_offset_min` comes from the position: UK clock in Britain and Ireland, UTC in Iceland, nearest whole hour by longitude elsewhere.
- **`get-ai-advice-v2`:** today uses the step for now; a later day the step nearest midday. A date MET has no step for gets the historical average; it used to get today's weather.
- **`get-weather-forecast`:** with a `date`, `temperature` is the midday step's, `precipitationProbability` and `humidity` can be `null`. The "beyond" body also carries `credit`, `days` and `beyond_from`. Test venues are not filtered (only weather for a position is returned).
- **PWA forecast screen:** there was none (`getWeatherForecast` was unused). The days are a fold-out list on the venue results page.
- **Dry run** accepts a missing `source`. A delete with an email identity and no password is 400 `password_required`.
- **Not recomputed** after a witness is removed: `confidence_score` and `verification_tier` (only `n_witnesses`).
- **`set_sessions_unshared`** matches on `user_id`, so it cannot be used after the account is gone.
- **`PLAN_ENGINE_V6`-style switch added:** `WEATHER_METNO_V8`; false is the pre-310 Open-Meteo forecast.

Credits used by prompts 310 and 311 together: about 28
Credits remaining: 39.41
