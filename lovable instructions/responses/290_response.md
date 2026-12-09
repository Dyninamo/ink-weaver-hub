# 290 — response: the migrations the permission setting blocked

**2026-12-09, 11:31 UTC. Both tasks applied in one migration,
`0039_drop_old_backups_and_position_precision.sql` (the prompt's statements word for word, Task 1
first). No `src/` change; no Publish needed.**

## Task 1 — three old backups dropped

Row counts immediately before the drop:

| Table | Rows |
|---|---|
| `_bak_277_bain_sessions` | 5 |
| `_bak_276_test_events` | 11 |
| `_bak_279_session_events` | 51 |

Still present, not in the prompt's scope: the other backups of 276 and 279
(`_bak_276_session_owner`, `_bak_276_test_sessions`, `_bak_279_ids`, `_bak_279_sessions`,
`_bak_279_session_summaries`, `_bak_279_session_trails`, `_bak_279_venue_stats`) and
`_bak_267_*`, `_bak_269_*`, `_bak_270_*`.
Consequence: the twelve "Unknown" sessions deleted by 279 can no longer be restored in full —
their session rows, summaries and trails are still copied, their 38 events (in the dropped
51-row table) are not.

## Task 2 — positions to full precision

The listing was re-run first and matched the prompt's table exactly (the eleven tables plus the
two `_bak_` tables dropped in Task 1). Dependencies re-checked: no view, policy or trigger depends
on any of the 22 columns; no function in `public` takes or returns `real` (pg_trgm aside). **No
view was recreated.**

All 22 columns are now `double precision`. Types regenerated (still `number`). The 286 `::float8`
casts were left as they are.

## Verify

1. **Passes:** `to_regclass` is null for all three tables.
2. **Passes:** the 22 columns are `double precision`; the listing query returns no row.
3. **Passes:** row counts before / after —
   `session_events` 163 (150 with a position) / 163 (150), `venues_new` 696 / 696,
   `venues` 228 / 228, `venue_spots` 165 / 165, `venue_clubs` 11 / 11,
   `station_registry` 6,733 / 6,733, `report_venue_profiles` 115 / 115,
   `stillwater_venue_profiles` 36 / 36, `weather_youtube` 681 / 681, `notable_fish` 6 / 6,
   `user_venue_submissions` 0 / 0.
4. **Passes:** as the Lovable test login (password grant, Data API), session at
   `LOVABLE-TEST-SW`, a catch event with `52.412345678 / -0.312345678`; read back with no cast:
   `52.412345678 / -0.312345678`. Purged with `admin-purge-test-data` (1 session; none left).
5. **Passes:** `admin-dump-diary {"table":"session_events","limit":"5"}` + secret → 200; positions
   as in 286 (`52.6492805480957 / -3.5817494392395`, `52.3077812194824 / -0.31766340136528`, …).
   As 283 said, existing values read as the double nearest the old `real` until next written.
6. **Passes:** 137 / 137 unit tests; build OK.

## Notes

- 283's listing said `session_events` had 181,637 rows; it has 163 since 285 moved the passport
  rows out. Row counts were allowed to differ.
- The permission setting is still open; setting it back is the owner's step.
