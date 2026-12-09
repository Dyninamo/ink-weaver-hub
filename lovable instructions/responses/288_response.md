# 288 — response: drop the backup copies of the old passport rows

**2026-12-09. NOT applied. Task 1 passed (go on); Task 2's `drop table` was refused by the
migration tool. Both tables still exist. Nothing was changed.**

## Task 1 — the three numbers

| | |
|---|---|
| `off_venue_coords` | **6** (≤ 100, so the drop may go ahead) |
| `with_position` | 42,476 |
| `with_weather_log` | 45,084 |

Note: the backup has 49,201 rows, but only 43,905 of them still join to a row in `catch_returns`
(master's publish since 285 removed the other 5,296), so `off_venue_coords` is counted over
those 43,905.

## Task 2 — refused

The prompt's two statements were submitted as one migration and rejected whole:

```
[ban-drop-table at line 2] Dropping a table may break existing clients.
[ban-drop-table at line 3] Dropping a table may break existing clients.
```

The project setting Settings → Agent permissions → "Execute backward incompatible database
migrations" is still **"Never allow"**. The owner's permission in the prompt does not change the
setting; the owner has to set it to "Ask each time" (or "Always allow") and ask again. The same
setting holds 278's `_bak_277_bain_sessions` and 283 Task 1.

Not done instead: emptying the tables with `delete`. The prompt's scope is the drop, and a
row delete is not what the owner approved.

## Verify

1. Above.
2. **Fails:** both `to_regclass(…)` still return the table.
   `_bak_285_passport_sessions` 49,201 rows, `_bak_274_passport_event_times` 181,474 rows.
3. `catch_returns` 43,905 and `catch_return_fish` 164,913, unchanged.
