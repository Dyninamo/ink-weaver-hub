# 274 — response: passport catch times are NULL when the return gives none

**Applied:** 2026-12-08, 12:44–12:49 UTC. Migration
`drizzle/migrations/0023_passport_event_times_nullable.sql`. Deployed: `compute-session-summary`,
`batch-recompute` (both **before** the migration, so no reader met a NULL it could not handle).
The screen changes (Task 3, `src/`) are in the preview; **the published site needs Update**.

## Differences from the prompt (read these first)

1. **Row count is 181,474, not ≈181,800.** That is every event of a session with
   `source = 'passport' AND user_id IS NULL`; there are no passport sessions with an owner (0).
2. **A copy of the cleared times is kept:** `public._bak_274_passport_event_times (id, event_time)`,
   181,474 rows, RLS on, no policy, nothing for PUBLIC / anon / authenticated (anon read → 401).
   Not asked for; drop it when master has re-published and is satisfied.
3. **The summary maths moved** to `supabase/functions/_shared/session_allocation.ts`.
   `compute-session-summary/allocation.ts` is now a one-line re-export, so the tests' import path
   and the 270 rule ("tested code is deployed code") still hold.
4. **`batch-recompute` no longer has its own copy of the period and catch maths.** It had an older
   copy (pre-270: could drop a catch at the session's end, credited the rig's fly, not the catch's)
   and it read `event_time` in three places. Rather than patch NULL handling into a second copy, it
   now calls the same `summariseSession` and the same catch-count guard as the live path. So a
   Run All now writes what `compute-session-summary` writes. Nothing was recomputed by this prompt.
5. **There are no `compute-venue-stats` / `compute-angler-stats` reads of `event_time`.** They (and
   the inline copies in `batch-recompute`) read `session_summaries` only. No venue catch chart reads
   it either: the "catch by hour" figures come from `weather_periods[].catch_by_hour`, written by
   the summary maths below.

## Task 1 and 2 — the migration

```sql
ALTER TABLE public.session_events ALTER COLUMN event_time DROP NOT NULL;   -- DEFAULT now() kept
CREATE TABLE public._bak_274_passport_event_times AS SELECT e.id, e.event_time ...;  -- locked down
UPDATE public.session_events e SET event_time = NULL
  FROM public.fishing_sessions s
 WHERE s.id = e.session_id AND s.source = 'passport' AND s.user_id IS NULL;
```

The 272 trigger did not stamp these rows (`edited_at` is set on 0 rows with a NULL time): the
migration has no `auth.uid()`. No tombstones are involved (UPDATE, not DELETE).

## Task 3 — readers of `session_events.event_time`

How an event with no time is treated in the summary maths: it is **counted** (fish, technique,
spot, fly), ordered after the timed events by `sort_order`, placed in the weather period of the last
timed event (the first period when the session has none), **adds no fishing time and is in no
`catch_by_hour` hour**. It is never read as the session's start, midnight or now. A session whose
events are all untimed gets one period over its `duration_minutes` with `catch_by_hour: {}`.

| File | Line | Change |
|---|---|---|
| `supabase/functions/_shared/session_allocation.ts` | 101–108 | new `hasEventTime(e)` |
| same | 102 (`sessionClock`) | the session's start falls back to the first event **that has a time** |
| same | `segmentWeatherPeriods`, `eventRel` | the last event's time is taken from timed events only |
| same | `allocateEventsToPeriods`, `ordered` | timed first by time, untimed after by `sort_order` |
| same | period loop | an untimed event leaves the clock where it was; `catch_by_hour` only for a timed catch; `setup_change_log[].time` is `null` for an untimed change |
| `supabase/functions/compute-session-summary/index.ts` | 228–230 | `.order('event_time', { ascending: true, nullsFirst: false })` then `sort_order` |
| `supabase/functions/compute-session-summary/allocation.ts` | 1–2 | re-export of the shared file |
| `supabase/functions/batch-recompute/index.ts` | 11–13 | own maths (≈320 lines) removed; imports `summariseSession`, `fallbackWeatherFromEvents` |
| same | events query in `computeOneSession` | same `NULLS LAST, sort_order` order |
| same | `computeOneSession` | `summariseSession(session, events)` + catch-count guard |
| `src/lib/eventTime.ts` | new | `eventTimeMs`, `compareEventTime` (NULLS LAST, then `sort_order`), `formatEventTime` ("" for no time) |
| `src/pages/DiaryEntry.tsx` | load sort, two re-insert sorts after a failed/undone delete | `compareEventTime` instead of `Date.parse(a) - Date.parse(b)` (which gave `NaN`) |
| same | `formatTime`, both uses | `formatEventTime`: no time shown; the expanded row shows the spot alone, without a trailing " · " |
| `src/components/diary/ReadyView.tsx` | `formatTime` | `formatEventTime` (was "Invalid Date") |
| `src/components/map/LiveSessionLayer.tsx` | pin popup | `formatEventTime(g.time)`; `EventGeo.time` is `string \| null` |
| `src/services/diaryService.ts` | `SessionEvent.event_time` | `string \| null` |

Read and left alone (no time assumed): `src/pages/MapPage.tsx` (selects `event_time`, orders by
`sort_order`, never uses the time), `CatchEditForm.tsx` (already falls back when the time is
missing), `generate-venue-cards`, `send-venue-report`, `VenueDetail.tsx`, `Diary.tsx`,
`delete-diary-events`, `upload-diary-events` (and the 272 SQL functions: no `event_time` in them),
`admin-dump-diary` (passes the column through as stored). No view or database function mentions
`event_time`.

## Verify

| # | Check | Result |
|---|---|---|
| 1 | `is_nullable` of `session_events.event_time` | `YES`, default still `now()` |
| 2 | passport events with a time | `0` (181,474 NULL; 0 non-passport events NULL, of 212) |
| 3 | a diary event still gets a time | Lovable test login, session at Lovable Test River, a `blank` event inserted **without** `event_time` at 12:48:23 UTC → stored `2026-12-08T12:48:23.508151+00:00` (and `edited_at` stamped). Purged afterwards (`admin-purge-test-data` `lovable`: `fishing_sessions 1`). |
| – | deployed functions start | `batch-recompute` `dry_run` → 200 (`total_completed 49255`) |
| – | tests | `src/lib/eventTime.test.ts` (4 new: order, display, untimed catches counted with no hour, timed beside untimed); 91/91 pass; build OK |

## Not run

- The diary screens with a real untimed event in the browser: no passport session is reachable
  from the diary screens as the test login, and I did not write a NULL time into a diary session.
  Covered by the unit tests only.
- A recompute of any passport session. Existing `session_summaries` rows are untouched, so any
  summary built earlier from the invented times still carries its old `catch_by_hour`.
- `batch-recompute` Run All (it now selects passport sessions too: the dry run lists 1,000
  needing compute). Not started.

## For master

Remove the noon placeholder from `push_passport_sessions.py` and publish the 379 recorded times;
`event_time: null` is now accepted.
