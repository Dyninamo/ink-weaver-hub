# 282 — response: PWA trail map, moving and adding events on the trail

**Applied 2026-12-08 (preview; needs Publish for the screens).** Migration
`drizzle/migrations/0032_session_events_position_source.sql`; the rest is `src/`.

## What was done

| Task | Result |
|---|---|
| 1 SQL | Task 1's SQL word for word. `position_source` is in `types.ts`. No backfill (181,637 events, all NULL after the check's clean-up). |
| 2 `getSessionTrail` | Pages of 1,000 with `.range(from, from + 999)`, same order, stops at 20 pages and logs `trail.read_capped`; throws on error. `DiaryEntry` shows "Couldn't load the GPS track" + Retry on the trail line and the Map tab, and logs `error` / `trail_read`. |
| 3 `src/lib/trailVisits.ts` | The prompt's code, unchanged. |
| 4 Map tab | Timeline · Map · Fish · Stats. `src/components/diary/SessionTrailMap.tsx`: trail line, green start / red end, pins in the timeline's colours (grey for other types), dashed outline for `manual`, pin card with **Show in timeline** and **Move**, "N events have no position" with **Place on trail**, "No GPS track for this session". |
| 5 Move | Behind `guardEdit`. Banner, draggable pin, one-minute slider, "Was → Now", Save / Cancel, **Off the trail** switch, the "more than once" chooser, the change note. Saves exactly the fields in the prompt, reloads the events and calls `compute-session-summary`. |
| 6 Add on the trail | Tap → `findTrailVisits` → "Add a catch here at HH:MM?" → `CatchEditForm` in add mode at that time (new `initialTimeMs` prop). Behind `guardEdit`. |
| 7 `position_source` | `eventFixFields` next to `fixFields`; used in `CatchFlow`, `LostFlow`, `BlankFlow`, `ChangeFlow`. `CatchEditForm` sends `'trail'` when the position comes from the trail and nothing when an edit keeps the old one. |

## Differences from the prompt

1. **Imperative Leaflet, not react-leaflet.** `FishingMap.tsx` itself uses plain Leaflet on a div
   ref (project rule since the React 18 "render2 is not a function" fault), so the new map does too.
2. **Active sessions have no tab page in the PWA** (`DiaryEntry` hands a running session to
   `ActiveSessionShell` / `ReadyView`). The read-only map is a **Show map** button at the bottom of
   the running-session screen (`LiveTrailMap.tsx`); it reads the trail afresh each time it opens.
3. **`VenuePickerOverlay` does write an event** (the "mid-session venue switch" change, with the
   fix), so it uses `eventFixFields` too; otherwise that event would have a position and no source.
4. **"Recompute the summary as the catch editor does after a save": the catch editor does not
   recompute.** `handleEditorSaved` only reloads. A move calls `triggerSessionSummary`; catch add /
   edit / delete on a finished session (including Add catch here) still leave the summary as it
   was. Say if those should recompute too.
5. **No trail → no Move and no Place on trail** ("no trail tools"), so an event of a session
   without a trail cannot be placed by hand. Say if Off-the-trail should be offered there.

## Finding: event positions read back at about 11 m

`session_events.latitude` / `longitude` are `real`. The stored value is good to under a metre, but
the Data API prints a `real` with 6 significant digits, so every reader through it (the PWA,
`admin-dump-diary`) sees latitude to 4 decimals (11 m steps; e.g. 52.901764 reads 52.9018).
`session_trails` is `double precision` and unaffected. Not changed (a type change is a breaking
migration). A pin can therefore sit up to ~5 m off the line it was snapped to.

## Verify

1. Migration holds Task 1's SQL; `position_source: string | null` in `types.ts`. ✔
2. `getSessionTrail` has `.range(` and no `return []` on error. ✔ (3 unit tests: 2,345 points in 3
   pages; error throws; 20-page cap logs.)
3. `trailVisits.test.ts`: the seven cases pass; `deriveFix.test.ts` still passes. 128/128 overall.
4. `eventFixFields(null)` is `{}`; with a fix it carries `position_source: 'gps'`. ✔
5. Preview, Lovable test login, Lovable Test Stillwater, seeded finished session (61-point trail:
   north 300 m, east 300 m, back along the same line; catch 09:05, blank 09:10 with no position,
   change 09:15), all passed:
   - Map tab: trail, 2 pins, "1 event has no position".
   - Move the catch: edit warning shown first; a drop 150 m from the trail refused and the pin went
     back; drag along the trail then slider → 09:12; saved `event_time`, position on the trail,
     `position_source = 'trail'`, `edited_at` stamped; timeline re-sorted (blank before catch).
   - Move the change off the trail: slider hidden, time 09:15 unchanged, `'manual'`,
     `gps_accuracy` NULL, dashed pin.
   - Place the blank on the trail at its own time → `'trail'`.
   - Tap the trail → Add catch here → saved at 09:02 on the trail with `'trail'`.
   - Tap the twice-walked leg → "You were here more than once" with 09:29/09:30 and 09:50; a tap away
     from the trail does nothing.
   - Show in timeline switches tab.
   - New running session: live catch has `position_source = 'gps'`; Show map has a pin card and no Move.
   Test data purged (`admin-purge-test-data`, lovable); test lines removed.

## Not checked

- The trail read failing in the browser (message + Retry): built, unit-tested for the throw only.
- A save error on a move (toast, pin back); a trail over 1,000 points in the browser; a session
  with events but no trail; touch dragging on a phone (mouse only); offline.
- The summary function's result after a move at a real venue (the test venue writes no figures).
