# 306 response — batch: sharing, forecast, rigs, purge, security

**Applied 2026-12-10.** One pass, unit tests only, no live calls and no clean-ups, as asked. Functions deployed; migrations applied.
The prompt's header says "drafted, not sent"; Nick uploaded it, so it was applied. S1/S2 skipped (moved to 307, not received here). S14 not done.

## Migrations

- `0049_306_security_profiles_shares_stats_caps.sql` — S3, S4, S5, S7 index, S10.
- `0050_306_s11_sync_allowed_tables.sql` — S11.
- `0051_306_s6_delete_auto_gauge_mappings.sql` — the S6 delete (123 rows: 111 `nearest_auto`, 12 `same_river_auto`; `venue_station_map` 582 → 459).

The SQL is in those files. Points worth knowing:

- **S3:** `handle_new_user()` also treats an empty metadata name as missing (`NULLIF(…, '')`), then `''`.
- **S4:** `get_share_link` was dropped and re-created (return type changed) as `TABLE(link_id, type, card_snapshot, expires_at)`; EXECUTE to anon, authenticated, service_role. `share_links` had 0 rows, so the snapshot clean-up changed nothing. `SessionShareView` used `profile_id` only to pick the avatar colour; it now uses `link_id` (the colour of an existing link's avatar can differ). The published build reads a missing `profile_id` as `""`, so it keeps working before the next publish.
- **S5:** `angler_venue_stats` before: 8 rows, 0 without a summary, 4 with `general_ability`. After: 8 rows, 4 with `general_ability` (recomputed). `venue_stats` 7 → 7. Assertions (anon/authenticated hold no INSERT/UPDATE/DELETE on `angler_venue_stats` or `share_links`; anon cannot read `public_profiles`) passed.
- **S10:** as written; `created_at := now()` and the advisory lock sit after the source guard and before the resend check.
- **S11:** the three functions were not pasted whole. The migration reads each definition (`pg_get_functiondef`), inserts the check at a fixed line (fails if the line is not found exactly once) and re-creates it, so bodies and grants are otherwise unchanged. Assertions passed: `sync_register` **and** `sync_begin` raise for `app_admins`, `admin_access_log`, `test_fixtures`, `fishing_sessions`, `user_profiles`; `sync_register('sync_probe', …)` succeeds with its existing values.

## For Claude — things that need a decision

1. **S11 now refuses two tables master has registered:** `venue_station_map` and `venue_aliases` are in `sync_targets` but not in the 65-name list. A publish of either now fails with "… is not a publishable table". If they should publish: `INSERT INTO public.sync_allowed_tables VALUES ('venue_station_map'), ('venue_aliases');`. All 65 listed names exist as tables.
2. **`forecast_override` is now admin-only** in `get-ai-advice-v2`, so a test login can no longer use it (it is silently ignored).
3. **S13 name matching:** `venues_new` has no normalised-name column. A name is matched with `.eq('name', trimmed)`, then by `venue_aliases.alias_norm = normalise(name)` (confirmed aliases; 692 of 696 venues have one). No `ilike`.
4. **S13 is behind a constant**, `SAFE_CACHE_V7` in `get-venue-advice` (project rule: the earlier path stays selectable). New cache key: `venue-advice-<venue_id>-<date>-…-k7`, so the first call per venue/date rebuilds. A venue is now resolved on every call, cache hits included (one extra read, and a provisional/unlisted venue is refused before the cache).
5. **S6:** the request-side test for a `*_auto` row uses the station registry rows already loaded for the request (a box of `MAX_DISTANCE_KM`); a gauge outside it counts as too far. `river_hint` over 120 characters is also a 400.
6. **S7:** the confirmed-sender check reads `email_confirmed_at` from the JWT's user. Over the per-recipient cap the body is `{"error":"recipient limit reached"}`, over the global cap `{"error":"daily limit reached"}`, both 429. `SHARE_EMAIL_GLOBAL_DAILY` is not set, so the default 100 applies.
7. **S9:** a shared `_shared/body.ts` (`readJsonBody`, `badBodyResponse`, `isUuid`). `get-weather-forecast` 400s no longer echo the venue. `compute-session-summary`'s catch had no log line; it has one now.
8. **S8, ask-ghillie:** the weather snapshot keeps numeric `temp, temp_c, wind_speed, wind_mph, pressure, pressure_mb, cloud_pct, humidity, precip` and a compass `wind_dir` (1–3 of N/E/S/W); everything else (including `conditions`) is dropped, and the stored `weather_snapshot` is the cleaned one. The PWA sends `temp / wind_speed / pressure`, which the prompt text never read before; it reads both spellings now. The name lookup without a `venue_id` is `.eq`, not `ilike`. `venue_type` other than stillwater/river is a 400.

## Task 2 — other places that used the random forecast

None. `getWeatherForecast` in `src/services/weatherService.ts` is the only caller of `get-weather-forecast`, and nothing in `src/` imports it (dead code). It was still updated: `available: false` becomes an unavailable weather object whose `conditions` reads "Forecast available from 15 Dec", with `availableFrom`. The response also no longer echoes an unknown venue name. Days are counted in UTC.

## Files

- Task 1: `src/services/shareService.ts` (`newShareToken`, client insert, `shareViaSMS` removed), `src/components/ShareDialog.tsx` (SMS and message box removed).
- Task 2: `get-weather-forecast/index.ts`, new `get-weather-forecast/range.ts`, `src/services/weatherService.ts`, `adviceService.ts` (type only).
- Task 3: `src/services/rodTree.ts`.
- Task 4: `admin-purge-test-data/index.ts` (`angler_rigs`, `angler_lines`, `venue_outreach`, each counted).
- S4: `src/pages/SessionShareView.tsx`. S6: `get-river-conditions/index.ts`, new `mapping.ts`. S7: `share-via-email/index.ts`, `email_html.ts`, new `recipient.ts`.
- S8: new `_shared/ai_input.ts`; `get-ai-advice-v2`, `get-fishing-advice`, `ask-ghillie`, `_shared/anthropic.ts`, `_shared/admin_auth.ts` (`isAdminEmail` exported).
- S9: new `_shared/body.ts`; the 12 functions named. S12: `admin-dump-diary/index.ts`. S13: `get-venue-advice/index.ts`.
- Tests: `src/services/shareService.test.ts`, `src/services/rodTreeSave.test.ts`, `src/lib/prompt306.test.ts`, `src/lib/prompt304.test.ts` (email has no message/advice now).

## Tests

222 of 222 pass (was 196); build OK. `deno check` on the 18 changed functions shows only errors that were there before, on lines this prompt did not touch (`get-river-conditions` ranking types, `_shared/env.ts`, `submit-notable-fish`). Verification 1–6 covered by the tests and the migrations' own assertions.

## Not checked

Nothing was called live: no share made in the app, no email sent (the key is still refused), no forecast, advice, ghillie, river or purge call, no publish run by master. The PWA parts (share dialog, shared-session avatar, rig save) need a publish.

Functions that import `_shared/anthropic.ts` or `_shared/admin_auth.ts` but were not in this prompt were not redeployed; they pick the changes up at their next deploy.
