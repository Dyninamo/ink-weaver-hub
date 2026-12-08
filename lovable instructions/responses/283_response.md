# 283 — response: totals follow catch edits; placing without a trail; position precision

**2026-12-08. Tasks 2 and 3 applied (preview; need Publish). Task 1 NOT applied: the migration
was refused.**

## Task 1 — NOT applied (blocked by a project setting)

The migration tool rejected every `alter column … type double precision` ("changing-column-type …
may break other clients"). The project's Agent permission "Execute backward incompatible database
migrations" is "Never allow" (the same setting that stopped 278's `DROP TABLE`). Nothing changed.
The additive route (new columns under new names) was not taken: the phone, `publish-table` and
`admin-dump-diary` all use the existing names. **Needs the owner:** set that permission to "Ask
each time", then ask again; the SQL below is ready.

Columns that match the rule (type `real`; exact row counts, 2026-12-08):

| Table | Columns | Rows |
|---|---|---|
| `session_events` | `latitude`, `longitude` | 181,637 (150 with a position) |
| `venues_new` | `latitude`, `longitude` | 696 |
| `venues` | `latitude`, `longitude` | 228 |
| `venue_spots` | `latitude`, `longitude` | 165 |
| `venue_clubs` | `latitude`, `longitude` | 11 |
| `station_registry` | `latitude`, `longitude` | 6,733 |
| `report_venue_profiles` | `latitude`, `longitude` | 115 |
| `stillwater_venue_profiles` | `lat`, `lng` | 36 |
| `weather_youtube` | `latitude`, `longitude` | 681 |
| `notable_fish` | `exif_latitude`, `exif_longitude` | 6 |
| `user_venue_submissions` | `submitted_latitude`, `submitted_longitude` | 0 |
| `_bak_276_test_events` | `latitude`, `longitude` | 11 |
| `_bak_279_session_events` | `latitude`, `longitude` | 51 |

- **No view depends on any of them** (the four views `diary_as_reports`, `public_profiles`,
  `model_inputs_ready`, `report_weather_summary` use no position column), so none needs
  recreating. No function takes or returns `real`.
- `fishing_sessions` and `session_trails` positions are already `double precision`.
- The two `_bak_` tables match the rule; say if they should be left out.
- After widening, a value reads as the double nearest the stored `real` (52.90176 →
  52.90176010131836): exact, but with float noise in the last digits until it is next written.

Ready SQL: one `alter table public.<t> alter column <a> type double precision, alter column <b>
type double precision;` per row of the table above.

## Task 2 — applied

- `triggerSessionSummary` returns `true` / `false` (`endSession` ignores it as before).
- `DiaryEntry.refreshTotals`: after a successful catch add or edit, after a catch delete that
  actually went through (not on Undo), and after a 282 move: recompute, then reload. On `false`:
  toast "Your catch is saved, but the session totals didn't update" with **Retry** (for a move:
  "Your event is saved…").
- A delete that finishes after the angler left the page still recomputes; it reloads only if the
  page still shows that session.
- Not covered: a catch saved offline (queued) triggers the recompute before the queued row
  exists, and the later replay does not recompute.

## Task 3 — applied

- No trail: the map centres on the events' positions, else the session's `latitude` /
  `longitude`, else the venue (`venues_new` by `venue_id`; by name when the session has no
  `venue_id`). None → "No position for this session or its venue", no map, no Place.
- No trail: **Move** on a pin and **Place** on an unplaced event, switch on and locked, no slider;
  a tap places an event with no pin, the pin drags. Saves `latitude`, `longitude`,
  `gps_accuracy: null`, `position_source: 'manual'`; time unchanged; behind `guardEdit`.
- With a trail: **Place on trail** and **Place by hand**.

## Verify

1. Column list above; no view recreated. **Migration not applied.**
2. **Not run** (needs Task 1). Today a written `52.9008…` reads back `52.9008`.
3. Preview, Lovable test login, Lovable Test Stillwater: summary `total_fish` 1 → add a catch → 2;
   delete + Undo → catch kept and the summary row byte-identical after 8 s; delete both catches →
   `total_fish` 0, `blanked` true. ✔
4. Finished session, no trail, one catch without a position: map shown centred on the venue,
   "No GPS track for this session"; Place → edit warning → switch on and disabled, no slider, Save
   disabled → tap → "Time stays 09:05" → Save → `'manual'`, `gps_accuracy` NULL, time unchanged,
   position at the venue; then Move → drag → saved, still `'manual'`, time unchanged. ✔
128/128 unit tests pass. Test data purged.

## Not checked

- **Place by hand** on a session that has a trail; "No position for this session or its venue";
  the session's own position as the centre; the Retry toast (no failed recompute was produced).
