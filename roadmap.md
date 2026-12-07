# Roadmap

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
- [ ] 13 stale summaries for sessions named "Unknown" still count at AW-GRAFHAM (one has 0 fish for 1 catch) — waits on the owner's answer (leave / stop counting).
