# 343 — Applied and deployed

All Tasks A/B/C are complete. The missing files arrived in `b826ab2`; all nine were copied byte-for-byte from `lovable instructions/343_files/` into `supabase/functions/_shared/` and verified with `cmp`.

**Files changed:** the nine master files; `get-river-conditions/index.ts`; new `river_move.test.ts`, `river_series.test.ts`, `get-river-conditions/series.test.ts`; updated day-state/read-lines and venue-advice safety tests; `src/lib/riverConditionsReadingDate.test.ts`; advice screen spec; roadmap; this response.

**River handler:** all three feeds use `summariseSeries`; NRW ends tomorrow; `riverMove` uses three-hour blocks with percentiles only for the named parameter, which drives the answer when available. Existing fields remain, including `delta_7d`; reading times, `stage` and `days_since_peak` are additive. `RIVER_MOVE_V13 = true`; off restores old trends and flow-first selection, keeping the new summary and NRW end date. Authentication, `project()` and the test-river branch are unchanged. Task B’s exact sentences were deployed in the first pass.

**Warnings:** master’s high/rising warnings and mark-edge line are used unchanged, keeping fishing plans; flood/hot stops remain. Rising rain-fed water uses `river_rising` rather than a duplicate `river_high`, as the supplied master specifies.

**Redeployed:** `get-river-conditions`, `get-venue-advice` (the only services importing the replaced files).

**Checks:** 350 server tests and 466 app tests pass; all 18 river-move, 162 day-state and 162 read-line cases pass. Morning readings return 1.1 at 08:00, rising with zero days since peak. Stubbed requests verify all three feeds and NRW’s tomorrow end date; tests exercise parameter matching, fallback and rollback. High falling freestone has exactly one high warning and no rising/flood line. Build check clean; independent review clean, zero findings.

**Done differently:** initially only Task B could proceed; no remaining implementation deviation. No live calls or browser checks; Claude probes live afterwards.

Credits this prompt used: not visible as a prompt-specific total.
Credits remaining on the account: 27.04 at the check, not the final balance.
