# 286 — response: positions read at full precision (cast on read)

**2026-12-09. All three tasks applied. `admin-dump-diary` deployed; Task 2 (`src/`) needs Publish.
No migration.**

## Task 1 — the query's result

| table | columns |
|---|---|
| `_bak_276_test_events` | `latitude`, `longitude` |
| `_bak_279_session_events` | `latitude`, `longitude` |
| `notable_fish` | `exif_latitude`, `exif_longitude`, `platform_percentile` |
| `report_venue_profiles` | `latitude`, `longitude` |
| `session_events` | `latitude`, `longitude` |
| `station_registry` | `latitude`, `longitude` |
| `stillwater_venue_profiles` | `lat` |
| `user_venue_submissions` | `submitted_latitude`, `submitted_longitude` |
| `venue_clubs` | `latitude`, `longitude` |
| `venue_correlations` | `correlation` |
| `venue_profiles` | `temp_correlation` |
| `venue_spots` | `latitude`, `longitude` |
| `venues` | `latitude`, `longitude` |
| `venues_new` | `latitude`, `longitude` |
| `weather_youtube` | `latitude`, `longitude` |

(`platform_percentile`, `correlation`, `temp_correlation` match the pattern by name only.)

**Of the four tables in Task 2, only `session_events` and `venues_new` have `real` position
columns.** `fishing_sessions` and `session_trails` positions (and `session_trails.accuracy`) are
`double precision` already and read back in full, so they get no cast.

## Task 2 — the PWA

- `src/services/diaryService.ts`: `PRECISE_EVENT_POSITIONS = '*, latitude:latitude::float8,
  longitude:longitude::float8'`, used by `getSessionEvents`, and by the rows returned from
  `addEvent` and `updateEvent` (they are put straight into the screen's state). Also
  `PRECISE_VENUE_POSITIONS` for a venue column list.
- `src/pages/MapPage.tsx`: venue pins and event pins.
- `src/pages/DiaryEntry.tsx`: the venue position (283).
- `src/pages/VenueDetail.tsx` and `src/components/VenueSearch.tsx` (`VENUE_SELECT_FIELDS`, used
  for distance sorting): found by search, not in the prompt's list.
- The 282 trail map and event editing read events only through `getSessionEvents`, and the trail
  through `getSessionTrail` (already full precision), so `SessionTrailMap.tsx` itself has no read
  to change.
- Writes unchanged.

## Task 3 — `admin-dump-diary`

`select(PRECISE_POSITIONS[table] ?? "*")` with one entry, `session_events`. `session_trails` and
`fishing_sessions` keep plain `*` because they have no `real` position column (Task 1); checked
through the dump: trail `52.6848554 / -2.4537642`, session `52.2942612 / -0.2946805`.

## Verify

1. Above.
2. `::float8`: `diaryService.ts` 2 lines, `MapPage.tsx` 2, `DiaryEntry.tsx` 1, `VenueDetail.tsx` 1,
   `VenueSearch.tsx` 1, `admin-dump-diary/index.ts` 1. The trail map component has none (see Task 2).
3. `{"table":"session_events","limit":"5000"}` + secret: 163 rows, 61 columns, 150 with a position,
   **150 with more than 4 decimals** (before: 134 of 150 had exactly 4). First five:
   `52.6492805480957 / -3.5817494392395`, `52.3077812194824 / -0.31766340136528`,
   `52.285774230957 / -0.29496818780899`, `52.2860641479492 / -0.291907608509064`,
   `52.2910270690918 / -0.288612514734268`.
4. No migration.
5. This file.

Also, as the Lovable test login: an event written with `52.412345678` reads `52.4123` plain and
`52.4123458862305` with the cast; `venues_new` Grafham `52.3` → `52.2999992370605`. In the preview
the session's Map tab showed its 3 pins and the venue map its 694 venues, no page errors. Test
data purged.

## Not checked

- Moving a pin along a trail after this change (the tour's `map` journey).
- `venue_spots` and the other tables in Task 1 are outside the prompt and still read at 11 m.
