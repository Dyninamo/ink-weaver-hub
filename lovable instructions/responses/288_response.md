# 288 — response: drop the backup copies of the old passport rows

**2026-12-09. APPLIED on the second attempt (11:21 UTC), migration
`0038_drop_old_passport_backups.sql`. Both tables are gone. No `src/` change; no Publish needed.**

The first attempt earlier the same day was refused by the migration tool
(`ban-drop-table`, project setting "Execute backward incompatible database migrations" =
"Never allow"). The owner changed the setting and sent the prompt again; the same two statements
then ran.

## Task 1 — the three numbers (re-run immediately before the drop, same as the first attempt)

| | |
|---|---|
| `off_venue_coords` | **6** (≤ 100, so the drop went ahead) |
| `with_position` | 42,476 |
| `with_weather_log` | 45,084 |

Note: the backup had 49,201 rows, but only 43,905 of them still joined to a row in
`catch_returns` (master's publish since 285 removed the other 5,296), so `off_venue_coords` was
counted over those 43,905. The six off-venue rows were not listed before the drop (the prompt asks
for examples only above 100) and can no longer be read.

## Task 2 — drop

The prompt's two statements, word for word, as one migration. Rows at the time of the drop:
`_bak_285_passport_sessions` 49,201, `_bak_274_passport_event_times` 181,474.

## Verify

1. Above.
2. **Passes:** `to_regclass('public._bak_285_passport_sessions')` and
   `to_regclass('public._bak_274_passport_event_times')` both return null.
3. **Passes:** `catch_returns` 43,905 and `catch_return_fish` 164,913, unchanged.
4. This file.

## Still held by the same setting, not retried (outside 288's scope)

- 278: `_bak_277_bain_sessions` (still present, marked DEPRECATED).
- 283 Task 1: full-precision position columns.
