# 270 — delete all test data; session summaries count every catch, on the right fly

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Do Task 1 first, before 02:00 UTC if possible:** the master's nightly pull copies new diary
sessions at 02:00 and never deletes, so a test session at a real venue still on Supabase then is
copied into the analysis data for good. (Home sessions are skipped by that pull.)

## Task 1 — delete all test data (owner's decision, 2026-12-07)

### 1a. On the owner's account (`43928498-…`)

Delete, by id:

| What | Id | Made by |
|---|---|---|
| Diary session "Home", 7 Dec (13 events, "LOVABLE TEST" notes, trail, rod, weather log) | `5adf99f6-e616-4a12-8590-ec0faa601d88` | lovable_2, recreated 22:57 |
| Diary session "Grafham Water", 7 Dec 22:31 | `c3190ada-3845-45ef-8426-95c220e43bfc` | 267 Verify 3, recreated 22:57 |
| Ghillie question | `user_queries` `8ce1afa1-c65c-4e64-b6af-8984f3aeba6a` | lovable_2 |
| Saved advice query, Grafham Water 8 Dec | `queries` `cf52c66e-…` | 264 check |
| Saved advice query, "Home (River)" | the `queries` row 264's check left (its id is in `264_response.md`) | 264 check |

Since 268, deleting a `fishing_sessions` row removes its events, rods, trail, weather log and summary.
Before deleting, search the owner's rows for anything else a check made: `session_events.notes`
or `fishing_sessions.notes` starting "LOVABLE TEST", and rows your own logs (prompts 262–269,
lovable_1, lovable_2) say you created. **List each id and table in the response before deleting**;
delete only test rows. The owner's real sessions are untouched.

### 1b. On the two test accounts

`fishtest_ci` (`04730c73-2460-49a0-bb02-81a15642ef73`) and `fishtest_ci2` are throwaway accounts used
by master's tour and probes. Delete **their data**, keep the accounts and their `user_profiles` rows:
`fishing_sessions` (and so their children), `queries`, `user_queries`, `session_summaries`,
`angler_venue_stats`, `user_venue_history`, `user_venue_favourites`, `share_links`. Leave
`ai_usage_daily` (quota counters).

### 1c. Recompute what the deletions touched

`compute-angler-stats` for the owner at `AW-GRAFHAM`, and `compute-venue-stats` for `AW-GRAFHAM`.
Report each before and after (sessions, fish, last session date, total anglers).

## Task 2 — every catch is counted, in a period, on the fly that caught it

`supabase/functions/compute-session-summary/index.ts` has three faults.

1. **Catches fall outside every period and are dropped.** Periods are whole minutes of the day and
   an event belongs to a period only if `startMins <= mins < endMins` (`allocateEventsToPeriods`,
   the `periodEvents` filter). So an event is in no period, and **not counted**, when it is:
   - in the same minute as the session's end (the last period's end is exclusive; the recreated
     Grafham session's catch at 22:32:10 with a 22:31–22:32 period gave `total_fish 0`,
     `blanked true`);
   - before the first weather snapshot (the first period starts at `weatherLog[0].time`; before 267
     the first poll often came after the first catch);
   - after `end_time` (a catch added later on the session page);
   - after midnight (minutes of the day wrap to 0).
2. **Catches are credited to the rig's fly, not the caught fly.** A catch updates the counts of
   `currentSetup`, whose `fly_pattern` is whatever the last change or the first event said. On a
   two-fly cast both catches go to one fly (lovable_2 F3: Diawl Bach 2, Buzzer 0, while the events
   say one each). The catch row carries the fly that caught it (`fly_pattern`, `fly_size`).
3. **A change event erases the rest of the setup.** `currentSetup = extractSetup(event)` replaces the
   whole setup with the change row's fields, so a change that records only the retrieve sets style,
   rig, line, spot and fly to null, which then appear as "Unknown" technique, spot and fly.

Fix:

- **Times relative to the session.** Convert every time to minutes since the session's start
  (absolute: `(Date.parse(t) - Date.parse(start_time)) / 60000`, fractional). For weather snapshots
  (local `"HH:MM"`), convert with the existing offset and add 1440 whenever a snapshot's minute is
  earlier than the previous one, so a session over midnight stays in order. Keep the output
  `start`/`end` strings as they are now (local HH:MM).
- **Periods cover the whole session.** The first period starts at `min(0, first snapshot)`; the last
  ends at `max(session end, last event)`; the last period's end is **inclusive**. Any event still
  outside every period is assigned to the nearest one.
- **Guard:** after allocation, `totalFish` must equal the number of `catch` events. If it does not,
  log an error with the session id and both numbers, and write `total_fish` = the catch count.
- **Credit the caught fly.** For a `catch` event with a `fly_pattern`, credit the fly entry keyed by
  the event's own `fly_pattern`/`fly_size` (create it if needed); fall back to `currentSetup` only
  when the catch has no fly. Techniques and spots are still credited to `currentSetup`.
- **Merge changes.** On a `change` event, `currentSetup = { ...currentSetup, ...nonNull(extractSetup(event)) }`:
  only the fields the change actually carries replace the old ones.

Add tests for `allocateEventsToPeriods` (export it, or move it to a module a test can import):
a catch in the final minute; a catch before the first snapshot; a catch after `end_time`; a session
from 23:30 to 00:45 with catches either side of midnight; two catches on different flies of one
cast; a retrieve-only change after a fly was set (the fly is kept).

## Task 3 — recompute every diary session's summary

The faults are in every summary ever written, so recompute them all after Task 2 is deployed:

```sql
CREATE TABLE IF NOT EXISTS public._bak_270_summaries AS SELECT * FROM public.session_summaries;
ALTER TABLE public._bak_270_summaries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bak_270_summaries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_270_summaries TO service_role;
```

Then run `compute-session-summary` for every ended `source = 'diary'` session (the existing
`backfill-session-summaries` function, if it does exactly that), then `compute-angler-stats` for each
`(user, venue)` pair and `compute-venue-stats` for each venue that has summaries. Report: sessions
recomputed; how many summaries changed `total_fish` (with the largest changes, session id and old/new);
how many changed fly attribution; the owner's figures per venue before and after.

## Verify

1. Task 1: the list of deleted ids per table; the two test sessions and the test accounts' rows are
   gone; the owner's Grafham figures before/after.
2. Task 2: the new tests pass; grep the deployed function for the inclusive end, the guard and the
   fly credit from the catch row.
3. Task 3: the report above; no summary has `total_fish` different from its session's catch count.
4. Master re-runs `python scripts/tools/pwa_e2e_tour.py --only diary` (its summary check requires
   `total_fish 1`, not blanked).

## Rollback

Task 2: revert the function. Task 3: `TRUNCATE public.session_summaries; INSERT INTO
public.session_summaries SELECT * FROM public._bak_270_summaries;` then recompute angler and venue
stats. Task 1 is not reversible (the owner's decision).
