# Roadmap

- [x] 343: all nine master files copied unchanged; latest readings, three-hour trends, NRW tomorrow end date and wading warnings applied; 350 server / 466 app tests pass, review clean; both services deployed.
- [ ] 343 external: Claude probes live river cards and warnings.

- [x] 342: day sizes cover the card's own fly list; changed plan rows named without times; tested, deployed, response written.
- [ ] 342 external: Claude probes live.
- [x] 339: response fact added and verified; adapter and regressions pass; advice service deployed; review clean; Claude response saved.
- [ ] 339 external: master publishes venue response values; Claude probes live.
- [x] 340 and 341: master files arrived (4b141d4); applied, tested and deployed; responses and a reply for Claude written.
- [ ] 340/341 external: Claude probes live; publish the web card (fly-list question settled by 342).

- [x] 338: four master files copied unchanged; high-water no-wading line with plans retained; 263 server tests pass (153 day-state cases); typecheck/review clean; advice service deployed; Claude response written.
- [ ] 338 external: Claude probes live afterwards.

- [x] 336: master engine v2 copied unchanged; day-state plans and notes applied; 296 server / 462 app tests pass, including 81 seasonal and 162 day cases; typecheck/review clean; get-venue-advice deployed; Claude response written.
- [ ] 336 external: Claude probes live and updates phone rendering; web changes await publishing.

- [x] 335: both session pickers share the river/beat step; 459 app unit tests pass; typecheck clean; Claude response written.
- [ ] 335 external: Claude probes live pickers; web changes await publishing.

- [x] 334: river/beat helper, GPS metadata, whole-river/suggested-beat choices, nested sections, card note and Claude response; 445 app unit tests pass.
- [ ] 334 external: Claude probes live search and advice; web changes await publishing.

- [x] 332: admin quota bypass applied (0069); rollback SQL checks pass with no test usage retained; response written.
- [x] 333: classifier and safety-first card, migratory gate, closure (0070), 153 classifier cases, 292 server / 426 app tests pass; review safety finding fixed; server services deployed and response written.
- [ ] 332/333 external: Claude probes live; master publishes closures; Claude updates phone display.


- [x] 330: fixture-only scenario inputs and guarded admin writes applied (0067–0068); 126 server / 423 app tests pass, SQL access checks pass, typecheck clean, review 0 critical/high; three services deployed and Claude response written.
- [ ] 330 external: Claude probes live scenarios and adds the master manifest entry after completion.

- [x] 329: fishery-set boat times added to the fishing-hours line; invented boat details forbidden; 89 server / 423 app tests pass, typecheck/review clean; ask-ghillie deployed and response written.
- [ ] 329 external: Claude probes live answers; no live calls or test-login checks by Lovable, as requested.

- [x] 328: bank and boat narrative together, clarification disabled with compatibility retained; 86 server / 423 app tests pass, typecheck/review clean; ask-ghillie deployed and response written.
- [ ] 328 external: Claude probes combined bank/boat answers live; no live calls or test-login checks by Lovable, as requested.

- [x] 327: computed fishing-hours/sunset line and prompt rule applied; 86 server / 423 app tests pass, typecheck/review clean; ask-ghillie deployed and response written.
- [ ] 327 external: Claude probes live fishing-hours answers; no live calls or test-login checks by Lovable, as requested.

- [x] 326: fixed opening-hours boat/bank clarification before quota applied; 78 server / 423 app tests pass, typecheck and review clean; ask-ghillie deployed and response written.
- [ ] 326 external: Claude probes opening-hours clarification live; no live calls or test-login checks by Lovable, as requested.

- [x] 257: NULL-safe publishing and synchronized method/method_name aliases applied; database regression suite, both REST contracts, and signed-in venue methods verified; compatibility approach and master-side checks documented.
- [x] 258: two reading-date fields deployed; three regression tests passed; signed-in Itchen and Royalty calls verified; response log written.
- [ ] 258 NRW live verification: blocked — Llandetty has no matching row in venues_new, so coordinates cannot be resolved.
- [x] 259: venue advice wind banded on daily mean m/s, shown in mph; deployed; band test passed; response log written.
- [x] 259 signed-in Grafham Water check: passed on the user's side (test account, 2026-12-07): mean 3.3 m/s, max 4.8, band light. mph advice wording not checked live.
- [x] 260: venue advice cache key includes prose/data; failed prose not cached; deployed; signed-in Grafham check passed (no-prose then prose returned 814 chars). Failure path not exercised live.
- [x] 261: venue advice matches by condition type with the master's bands behind MATCH_V2; deployed; band tests pass; signed-in Grafham, Itchen and Abbey Dore calls checked. Card comparison is master-side.
- [x] 262: get-venue-advice is the one advice service behind ADVICE_V3 (migration, shared templates, river readings, Claude prose under quota); deployed; signed-in Grafham and Itchen calls checked; response log written.
- [ ] 262 venue sections and tactical plan with data: blocked — waits on master pushing venue_slices.advice and publishing advice_tactical_plans.
- [x] 263: advice text gets rule bands, labelled air/water temperatures and no pressure; daylight, wind-direction and temp+rain engine bands behind PROSE_FACTS_V4; deployed; signed-in Abbey Dore, Craven and Grafham calls and one prose call checked. Master's engine comparison and a matching daylight effect are not checked.
- [x] 264: PWA venue advice comes from get-venue-advice with the v2 sections alongside, behind VENUE_ADVICE_V5 / SAVE_QUERY_V5; migration, both functions and the client applied and deployed; signed-in service checks and browser checks (Grafham card, reopen, Home (River), did-you-mean) passed; response log written.
- [ ] 264 unchecked paths: a river venue's River section in the browser, the no-forecast note, the daily-limit note, a failed sections call, and both switches set to false were not run live.
- [x] 265: web trail recorder keeps the whole trail in storage, sends all of it on every upload, clears only after a successful final upload, and sends trails left behind; six tests pass; response log written.
- [x] 265 browser checks: Verify 2 and 4 passed in the exhaustive diary session (2026-12-07).
- [ ] 265 Verify 3 (end offline, leftover upload): not run — needs another session, and Home sessions count towards the owner's home venue.

- [x] 266: three definer functions closed to anon/authenticated (migration 0013), AGENTS.md rule added, anon probes 401, 22:00 UTC cron run succeeded after the migration; response log written.
- [x] Exhaustive diary session run on the owner's account (session 5adf99f6…): report lovable_2 with 13 findings; no code changed.
- [x] Test sessions 5adf99f6… (Home) and c3190ada… (Grafham, 267 check) deleted at the owner's request on 2026-12-07, with their tracks, events, rods, summary and the one ghillie question; owner's Grafham figures rebuilt (32 sessions, 23 fish, last 26 Nov); diary back to 48 sessions · 37 fish.
- [x] 267: diary events carry the right fly shape, rod number, position, species and weather (F1, F4, F7, F8); migration 0014 moved 23 events to rod 0 and renamed 17 Rainbow / 5 Brown; 59 tests pass; response log written.
- [x] 267 Verify 3: run in the preview on the owner's account at Grafham Water (session c3190ada…, kept): flies shown, no false fly change, catch has rod 0, position, Rainbow Trout and weather.
- [ ] 267 Verify 4: waits on the owner publishing, then master's tour.
- [ ] Diary findings F2, F3, F5, F6, F9–F13 in lovable_2: reported, not fixed — waits on the owner's go-ahead.
- [x] 2026-12-07: both deleted test sessions (5adf99f6… Home, c3190ada… Grafham) recreated from the test notes at the owner's request, approximate; figures rebuilt (Grafham 34 sessions, 25 fish; diary 50 · 40). Open for Claude: Grafham check session's summary counts 0 fish for a session with 1 catch.
- [x] 268 applied 2026-12-07 (session delete rules; failed-delete message). Open: delete check not run (owner kept the test session) — master's tour; publish for the message.
- [x] 269 applied 2026-12-07 (Home sessions count nowhere; 13 summaries backed up and removed; owner's Grafham 34→21 sessions, 25→17 fish). Open: master's tour.
- [x] 270 applied 2026-12-07: all test data deleted (owner confirmed); summaries count every catch on the caught fly; 24 summaries recomputed (3 changed fish, 11 changed fly). Open: master's tour.
- [x] 13 stale summaries for sessions named "Unknown" at AW-GRAFHAM: owner chose to leave them counting (2026-12-07); one keeps 0 fish for 1 catch.
- [x] 271 applied 2026-12-07: test_fixtures table and hidden venue TEST-TOUR; seven functions and the venue lists leave test sessions out; four leftover history rows deleted. Owner's search check passed in the preview.
- [ ] 271 open: publish (Update) for the hidden venue; master's tour for Verify 2 (fishtest_ci), 3 and 4; coordinates are 4.8 km from Elinor Trout Fishery, not >10 km; one test-account affiliation at AW-GRAFHAM left in place.
- [x] 272 applied 2026-12-08: last edit wins (edited_at, diary_tombstones, upload functions keep the newer edit, admin-dump-diary reads tombstones, queued writes carry their time, one-time warning on saved sessions). SQL suite and live secret-path checks pass; test rows removed.
- [ ] 272 open: publish (Update) for the warning and the queue; user-JWT upload path and Verify 9 (dialog in the browser) not run — master's tour / owner. Tombstone ids are uuid, and ownerless (passport) sessions leave no tombstone.
- [x] 273 applied 2026-12-08: each test fixture has an agent; Lovable test login (1590992b…) and four test venues added; TEST-TOUR retired (3 history rows); venue lists show a test venue only to its own agent's logins; admin-purge-test-data and test_fixtures in admin-dump-diary deployed. Checks passed as the owner and the Lovable login; test rows purged.
- [ ] 273 open: publish (Update) for the venue lists; fishtest_ci browser check and a diary-screen session at a test venue — master's tour. Secret is named TEST_LOGIN_PASSWORD_LOVABLE (LOVABLE_ prefix is reserved).
- [x] 274 applied 2026-12-08: `session_events.event_time` is nullable (default kept); 181,474 passport event times cleared (copy in `_bak_274_passport_event_times`); summary maths, diary screens and live map handle an event with no time; batch-recompute now runs the same summary code as the live path. Verify 1–3 pass.
- [ ] 274 open: publish (Update) for the screen changes; master removes the noon placeholder and publishes the 379 recorded times; row count was 181,474, not ≈181,800.
- [x] 275: no passport session has a summary (37 summaries, all owned diary); batch-recompute now takes owned sessions only and no copy of the venue angler count counts a missing owner; deployed; dry run 49 / 37 / 12, auth probes 401, row counts unchanged; response log written.
- [x] 276 applied 2026-12-08: three April Grafham sessions given their owner; two 2099 placeholder test sessions and their 11 events deleted (copies in `_bak_276_*`); real batch-recompute made 3 summaries (37 → 40); owner's Grafham 20/17 → 23/22, diary 51 · 42. Verify 1–4 pass.
- [ ] 276 open: master re-checks and says when `_bak_276_*` can go; the test-session deletes left no tombstone (ownerless sessions never do).
- [x] 277 applied 2026-12-08: share_diary_for_advice setting (default on), admin-dump-diary serves it, Settings switch; five June sessions moved from River Ure to River Bain (LS-BAIN), summaries rebuilt through compute-session-summary, stale LS-URE figures removed. Open: publish (Update) for the switch; master's pull and tour; `_bak_277_bain_sessions` until master confirms.
- [x] Found in 277, not fixed: batch-recompute cannot redo a session that already has a summary, and a venue's figures are left behind when its last summary moves away — waits on a prompt. Done in 278.
- [x] 278 applied 2026-12-08: angler and venue figures are computed in SQL and follow session_summaries through triggers (move, Home, delete); batch-recompute takes `session_ids` (max 200); the two River Bain sessions are `Bank`; database suite, 101 tests and live checks as the Lovable test login pass; real figures unchanged.
- [x] 278 closed by 290 (0039): `_bak_277_bain_sessions` dropped.
- [x] 279 applied 2026-12-08: one "Unknown" session moved to Grafham Water, twelve deleted (tombstones written, backups kept incl. 649 trail points), five orphan venue_stats rows removed; owner at Grafham 23/22 → 11/14; diary 51 → 39 sessions. Open: master's pull; 89 ownerless passport sessions are still named "Unknown".
- [x] 280 applied 2026-12-08: rod set-up tree tables (`angler_lines`, `angler_rigs`, `rod_tree_migration`, `rod_tree_migration_log`), `session_rods` links, `apply_rod_tree` (service role only), publish-table action, five more tables in admin-dump-diary; Verify 1–5 pass as the Lovable test login; test rows removed.
- [ ] 280 open: master's fishtest_ci run and the review of real users' trees; admin-purge-test-data does not cover the new tables (waits on master).
- [x] 281 applied 2026-12-08 (src only, not published): wizard chooser and "Rod set-ups" page use the rod tree; a session's set-up is read from its rod's events and session_rods is no longer rewritten; rigs keep the last flies at session end. 117 tests pass; Verify 1–5 pass in the preview as the Lovable test login; test rows purged.
- [ ] 281 open: DO NOT publish until the owner says master has run apply_rod_tree for every user; then master's tour. Settings link still labelled "Preset rigs" (owner's call).
- [x] 282 applied 2026-12-08: `position_source` column; trail read paged and failing visibly; `trailVisits.ts` (phone's rule); Map tab with pins, Move (on / off the trail), Place on trail, Add catch here; live events record `gps`. 128 tests pass; browser checks 1–9 passed as the Lovable test login; purged.
- [ ] 282 open: publish (Update) for the screens; master's tour. For Claude: catch add/edit/delete on a finished session still does not recompute the summary; event positions read back at ~11 m through the Data API (`real` columns); no hand-placing without a trail.
- [x] 283 Tasks 2–3 applied 2026-12-08: catch add / edit / committed delete on a finished session recompute the summary (Retry toast on failure); events can be placed or moved by hand without a trail (map centres on events, session, then venue) and "Place by hand" with one. Browser checks passed as the Lovable test login; purged.
- [x] 283 Task 1 closed by 290 (0039): 22 position columns on 11 tables now double precision; read-back as the test login passed.
- [x] 284 applied 2026-12-09: three shared diary-detail tables (signed-in read only; anon revoked), `diary_detail` and per-user `personal_record` in get-venue-advice behind `DIARY_DETAIL_V6` (`-d6`), opted-out anglers left out of the v2 Diary Network section, two Results cards; deployed; test-login checks and 9 tests pass.
- [ ] 284 open: publish (Update) for the cards; `diary_detail` with real rows waits on master publishing the three tables; `generate-venue-cards` and `venue_stats` do not honour the sharing setting (listed, not changed).
- [x] 285 applied 2026-12-09: 49,201 passport returns and 164,655 fish moved to `catch_returns` / `catch_return_fish` (service role only); `fishing_sessions` holds 40 diary sessions; no tombstones written; `admin-dump-diary` reads both. `source_id` is nullable (one probe row); `_bak_285_passport_sessions` kept until master confirms.
- [x] 286 applied 2026-12-09: session_events and venues_new positions read as float8 in the PWA and in admin-dump-diary; 150 of 150 event positions come back in full. Needs publish (Update).
- [x] 287 applied 2026-12-09: `catch_returns.outcome` (Blank 11,536 / Fished 32,369), `source_id` not null; reads still refused.
- [x] 288 applied (0038): both old passport backup tables dropped; `catch_returns` 43,905 and `catch_return_fish` 164,913 unchanged.
- [x] 289 applied 2026-12-09: passport trigger, function and two indexes dropped from `fishing_sessions`; `fishing_sessions_no_passport` check added; comments reworded; upload + summary check passed as the Lovable test login and was purged. Comments need publish (Update) when convenient.
- [x] 290 applied (0039): three old backups dropped, positions to full precision. Owner to set the migration permission back.
- [x] 291 applied 2026-12-09: `sindri` is a third test agent; Sindri's login is a fixture; master can mark/unmark test venues (only) through admin-upsert. Checks 1–4, 6 passed; 5 passed as owner and Lovable login, not run as fishtest_ci. Open: master adds his two Icelandic venues.
- [x] 292 applied 2026-12-09 (0041): `test_fixtures` closed; `venues_new`, `venue_station_map` and `suggest_venues` hide test venues in the database (own agent + admins only); `app_admins` / `is_admin()` is the one admin list; client uses `my_test_status()` and fails closed. Checks 1–7 pass (fishtest_ci by simulated identity). Open: publish (Update) for the screens; Claude's tour as fishtest_ci.
- [x] 293 applied 2026-12-09 (owner: build now, ignore the privacy-policy hold; he is the only user): `admin_access_log` (0042), `admin-view-diary` (admin JWT + two-step, logged), two-step sign-in in Settings for admins, `/admin/anglers` read-only pages. Refusals checked; 153 tests.
- [ ] 293 open: publish (Update); the owner sets up his authenticator and runs Verify 2–4 (needs two-step); privacy policy still not in the app.
- [x] 294 applied 2026-12-09: `poll-session-weather` uses the venue by id, else the angler's own position; no name match. Verify 1–5 passed as the Lovable test login (through the functions); purged.
- [x] 295 applied 2026-12-09 (0043): `venue_requests` intake table live (own pending request only, 5/24h and 20-pending caps); `venues_new` closed to user writes; PWA form files a request; admin page lists requests; purge covers them. Verify 1–6, 8, 11 passed; 7 in SQL only; 9 as the test login only.
- [ ] 295 open: publish (Update) for the form; Verify 10 (the two venue-email functions) not run; phone queue drain is master's check.
- [x] 296 applied 2026-12-09 (0044): a requested water becomes a provisional venue (`UR-…`) seen only by its requesters; `request-venue` (candidates, join, caps, idempotent), name normaliser 3,852 / 3,852, PWA form uses it, `admin-update-venue-requests`, dump and purge extended, service-role readers follow the rule. Verify 1, 2, 3a–c, 3f, 5 (form), 6, 7 passed; purged.
- [ ] 296 open: publish (Update) for the form; 3d/3e/4 ran in SQL and unit tests only (no second Lovable test login); the session wizard was not clicked through at a provisional venue; `UR-` ids can still appear on leaderboard / social card rows (for Claude).
- [x] 297 applied 2026-12-09 (0045): `reject_venue` / `undo_reject_venue` (service role only, through `admin-update-venue-requests`, dry run by default); unlisted venue ids kept off leaderboard, social card and daily card rows by one trigger; typed or scraped emails saved only on active venues; test-only provisional venues not offered to real anglers; a deleted account's requests kept without a user; `venues_new` in the admin dump. Verify 1, 2, 4, 5, 6, 7 passed as the Lovable test login; purged.
- [ ] 297 open: Verify 3 not run on `leaderboard_entries` itself (same trigger, checked on the other two tables); purge does not cover `venue_merge_log` / `venue_outreach`; five real phone requests ("May", "Upland Llyns Summer" ×4) are pending for master.
- [x] 298 applied 2026-12-09: weather snapshots carry `observed_at` and `utc_offset_min`, `time` is the clock where the weather is for; summaries place a snapshot by its instant, old entries by the old rule. 179 tests; Verify 2–4 passed as the Lovable test login (not fishtest_ci); purged.
- [x] 299 done 2026-12-09 (read only): sizes, dependencies, definitions, access and scheduled jobs reported in `299_response.md` and `299/`. Nothing changed.
- [x] 300 applied 2026-12-09: site address, app address and email sender come from `_shared/site.ts` (defaults = today's values), contact address from `src/config/site.ts`; the share email no longer logs the recipient. Share link checked as the Lovable test login; purged.
- [ ] 300 open: publish (Update) for Settings; `share-via-email` / `send-venue-report` not called; the Resend key is still refused (302).
- [x] 301 applied 2026-12-09 (0046): 17 tables and 2 views moved to schema `retired` (nothing dropped); upload functions no longer offer them (400). Verify 1–4 passed as the Lovable test login.
- [ ] 301 open: the drop (later prompt, after 30 days); `flies_legacy_20260423` keeps an FK to `fly_types`; `clear_table()` still lists `venues`; master's stage 1 not visible from here.
- [x] 303 applied 2026-12-09: "Continue with Google" on sign-in and sign-up; destination kept across the hand-off; only in-app paths accepted as `redirect`; offline worker leaves `/~oauth` alone. Email sign-in checked as the Lovable test login.
- [ ] 303 open: publish (Update); a real Google sign-in was not completed (Nick's check after publishing: same account, diary, rigs, admin).
- [x] 304 applied 2026-12-10 (0047): summaries server-written only; share email fully escaped with an atomic 20/day; venue report only to the venue's own address (typed address kept as `pending_review`); shared report shows a display name; share links only for own session / own group; OpenWeather cached 30 min with a 200/day cap; small fixes in summary, ghillie and venue-email functions. Verify 1–8 passed as the Lovable test login; purged.
- [ ] 304 open: publish (Update) for the venue email dialog wording; a real send, the parallel limits, `ask-ghillie` and `find-venue-email` redirects not run; admin confirm of `pending_review` addresses not built.

- [x] 305 applied 2026-12-10 (0048): the chooser shows the last three rigs used above the tree; picking a rig or keeping its last flies no longer moves the rig's `updated_at` (client and trigger). Verify 1–5 passed as the Lovable test login; cleaned up.
- [ ] 305 open: publish (Update) for the chooser; `saveToTree` still stamps `updated_at` when it reuses a matching rig (left as the prompt says, flagged to Claude); session-end write-back and the Settings rename not run in the browser.

- [x] 306 applied 2026-12-10 (0049–0051): advice sharing from the Dashboard writes its own links (SMS removed); no invented forecast; a matching-rig save is a use; purge clears rigs, lines and outreach; security S3–S13 (S1/S2 are 307, S14 deferred). 222 tests pass. Nothing called live, as asked.
- [ ] 306 open: publish (Update) for the share dialog, shared-session page and rig save; Claude's live probes; `venue_station_map` and `venue_aliases` are registered publish targets but not on the allowed list (now refused); `forecast_override` is admin-only.


- [x] 309 applied 2026-12-11 (0054): venue plan facts, plan engine (81/81 cases), season gate, rules line, eight-bucket read text, three new water kinds, tier 3 flies from the catalogue; all behind `PLAN_ENGINE_V6`. 238 tests pass. Nothing called signed-in, as asked.
- [ ] 309 open: publish (Update) for the plan message, rules line and notes on the results page; Claude's live probes; diff `plan_engine.ts` against master (it came through a chat paste); master to publish `venue_plan_facts` and the plans with `meta`.

- [x] 310 applied 2026-12-11 (0056): forecasts from MET Norway through `metno_cache` (Open-Meteo only for past days), OpenWeather removed; `delete-account` service, `delete_account()` routine, `/delete-account` page and a Settings link; sessions stamped `shared_for_advice`; 11 old backups and `openweather_cache` dropped. 255 app tests and 13 Deno tests pass. Nothing called live, as asked.
- [ ] 310 open: publish (Update) for the delete page, Settings link and forecast list; Claude's live probes (forecast, cache, dry run, a throwaway delete, 401/409/400); Claude to confirm whether shared sessions should stay in this database (all are deleted here; ids kept for master); the `OPENWEATHER_API_KEY` secret can be removed.
- [x] 311 applied 2026-12-11 (0055): `fly_month_rank` table; venue advice lists flies in month order without ungraded or banned flies, behind `FLY_LISTS_V7`. Tests pass.
- [ ] 311 open: master to publish `fly_month_rank`; the diary fly picker still orders by `fly_water_type_monthly`.

- [x] 312 applied 2026-12-11 (0057): `/queries` is the advice screen (venue and day from the question, one `AdviceCard` shared with `/results`), `ask-ghillie` answers from the same get-venue-advice answer with a dated cache; tab renamed "Advice". Deno 4/4, vitest 268/268.
- [ ] 312 open: publish (Update); Claude's signed-in probes (nothing was run in a browser); owner/Claude to say whether the sections dropped from the `/results` venue card (rod average, methods, diary network, your performance, data confidence, your record here) should return.
- [x] 313 applied 2026-12-11: `AdviceCard` restyled as one card in the house look (spec section 6); venue in a question found by the phone's `venueQueryCore.ts`. Vitest 274/274. Not opened in a browser; Claude probes. Preview only until published.
- [x] 314 applied 2026-12-11 (0058): no answer cache in `get-venue-advice` or `ask-ghillie` (42 stale rows deleted, `query_cache` kept and unused); advice pressure is sea level; the Ghillie is given dates written out. Vitest 281/281, Deno 4/4. Nothing called live, as asked.
- [ ] 314 open: Claude's live probes; `query_cache` is now unused and can be dropped in a later prompt.

- [x] 315: water-specific read text, gauge bands (0059), closed weekdays/dates, closed/thin answers and fly bans applied; both services deployed; 299 app tests, 36 Deno tests (including 81 plan cases) pass; no live tests as requested.
- [ ] 315 external checks: master publishes gauge_bands and closed_days, registers venue_slices for deletes and probes the live services; card changes remain in 317.

- [x] 316: private follows and push devices, incident claims/forwarding/photos, uncounted session tips applied (0060–0061); six services deployed; 322 app tests and 39 Deno tests pass; response written.
- [x] 316 Claude live verification reported in the updated prompt: 17/17 ownership, registration, auth-denial, unconfigured-push and tip-column checks passed as fishtest_ci/ci2; probe rows removed. Not rerun by Lovable.
- [ ] 316 pending: Firebase configuration, master incident contacts, concurrent 30-follow cap and merge probes, incident quota/concurrency, real sends, photo access and account cleanup. Follow trigger includes an advisory lock before counting; concurrency remains unverified.

- [x] 317: More feature list/tab/page, simpler Timeline and phone-matched advice wording applied; 342 app tests pass, typecheck clean, response written. No browser or live tests as requested; Claude checks screens after publishing.

- [x] 319: all sessions retained ownerless unless delete_shared; privacy and retention migrations 0062/0063 applied, rollback regressions passed, drops completed.
- [x] 319: dry-run-first recursive admin sweep, missing-bucket deletion handling, private stripped photos, expiring shares/controls and direct Google push deployed.
- [x] 319: review's shared-advice exclusion finding fixed using preserved session sharing stamp; 360 app tests and 48 Deno tests pass; response written.
- [ ] 319 external: Claude supplies the redacted sender (MAIL_FROM unchanged), Nick adds FCM_SERVICE_ACCOUNT, master calls transcript removal and nightly file sweeps, removes phone transcript purge code and probes live. Web screens await publishing.

- [x] 320: privacy agreements and objection migration 0064, full exports, exact report preview, local fonts/icons, catch outcome parity and restored Results applied; 380 app tests, 2 report tests and typecheck pass; review clean; three services deployed; response written.
- [ ] 320 external: publish web changes, Claude probes live agreement/sign-up, objection, downloads and report preview/send. No browser/live-send checks or production dist scan run by Lovable, as requested for unit-only verification.

- [x] 321: empty master gauge map (0065), mapped/none/legacy routing, exact-name resolution and removal of mapping writes applied; 402 unit tests, typecheck and review pass; river service deployed; response written.
- [ ] 321 external: master publishes venue_gauge; Claude probes mapped, explicit none, review and name-only requests live. No live calls were run by Lovable.

- [x] 322: seasonal weather-rule key (0066), target-month and venue hatch filtering applied; 47 shared server tests and 402 app tests pass, typecheck/review clean; advice service deployed and response written.
- [ ] 322 external: master publishes seasonal rules; Claude runs live probes. No live calls made by Lovable, as requested.

- [x] 323: Ghillie dates relative to today in London and sender default domain applied; 403 app / 64 server tests and typecheck pass, review clean; ask-ghillie deployed, response written.
- [ ] 323 external: Claude probes the live Ghillie; no live/test-login calls or mail sends run by Lovable.

- [x] 324: boat facts, guarded Ghillie clarification, both web choice screens and sign-out cleanup applied; 423 app / 70 server tests and typecheck pass, review clean; both services deployed and response written.
- [ ] 324 external: publish web changes and Claude probes the live boat/bank clarification. No browser, test-login or paid-answer checks by Lovable, as requested.

- [x] 325: exact question-kind boat/bank rules and tests applied; 70 server / 423 app tests pass, typecheck/review clean; ask-ghillie deployed and response written.
- [ ] 325 external: Claude probes the live boat/bank questions; no browser, test-login or live AI checks run by Lovable, as requested.

- [x] 331: test date and weather applied to the general forecast and full advice services, Home included; 136 server / 423 app tests pass, typecheck/review clean; both services deployed and response written.
- [ ] 331 external: Claude runs live probes with a test login; river scenarios need a test river state as well.
