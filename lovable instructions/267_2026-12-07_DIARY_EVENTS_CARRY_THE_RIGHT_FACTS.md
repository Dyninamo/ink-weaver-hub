# 267 — diary events carry the right fly, rod, position, species and weather

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it, it is
**published**, and the checks under "Verify" pass.
**Origin:** found twice, independently, on 2026-12-07: Lovable's exhaustive diary session
(`responses/lovable_2_2026-12-07_EXHAUSTIVE_DIARY_SESSION.md`, F1, F4, F7, F8) and master's scripted
tour of the published site (`scripts/tools/pwa_e2e_tour.py`, test account), which read the rows each
step wrote:

| Check (tour) | Row written |
|---|---|
| Catch form shows the wizard's flies | 2 positions say "No fly set" |
| No false fly change | 1 `change` event from Killer Shrimp to Killer Shrimp (`change_from.fly.name` → `change_to.fly.pattern`) |
| Event rod number = rod row | event `rod_index 1`, rod row `rod_index 0` |
| Catch has a position | `latitude` NULL although the GPS was live |
| Species spelling | `"Rainbow"`; the phone app writes `"Rainbow Trout"` |

Scope: the files named in each task, plus one migration. Do **not** change edge functions, the
trail recorder's upload logic (265), the advice pages, or anything about Home sessions (F2 is
waiting on the owner).

## Task 1 — one shape for a fly on the cast: `{ pattern, size }`

The rig builder writes `{ name, size }` (`src/pages/DiaryNew.tsx`: `validFlies` filters on
`.name` and is written to `session_rods.flies_on_cast` at line 294). Every reader expects
`{ pattern, size }`: `normaliseFliesOnCast` (`diaryService.ts:122`), `CatchFlow.tsx:126` and `:364`,
and the Change screen (which lists the wizard's flies as "point (empty)").

1. **Writer:** in `DiaryNew.tsx`, build `validFlies` as
   `{ [pos]: { pattern: f.name, size: f.size ?? null } }` for each position with a fly. The wizard's
   own state can keep `name`; convert only when writing.
2. **Readers accept both, through one function:** in `normaliseFliesOnCast`, treat an object with a
   non-empty `name` and no `pattern` as `{ pattern: name, size }`. Make `CatchFlow` (line 126) and the
   Change screen read the rod's flies through `normaliseFliesOnCast` instead of casting the raw jsonb,
   so rows already stored with `name` (back to May) show their flies.
3. **No change event for picking the same fly:** in `CatchFlow`, record a fly correction (and its
   `change` event) only when the picked pattern differs from the position's current pattern,
   case-insensitively.

## Task 2 — events carry the rod they were logged on

Rod rows are numbered from 0 (`DiaryNew` writes `rod_index: 0`). Live events are written without
`rod_index`, so they take the column default, **1**. The Switch-rod sheet counts events by rod
number and shows 0 catches for a rod that has them.

- Every live flow that writes a `session_events` row — catch, lost fish, blank, change (each field),
  spot, rod switch — sends `rod_index: activeRodIndex` (the value `ActiveSessionShell` already
  passes to `CatchFlow` as `rodIndex`).
- Migration (data), after the code change:

```sql
-- 267: web-app events took the column default rod_index 1 while their session has only rod 0.
CREATE TABLE IF NOT EXISTS public._bak_267_rod_index AS
  SELECT e.id, e.rod_index FROM public.session_events e
  WHERE e.rod_index = 1
    AND EXISTS     (SELECT 1 FROM public.session_rods r WHERE r.session_id = e.session_id AND r.rod_index = 0)
    AND NOT EXISTS (SELECT 1 FROM public.session_rods r WHERE r.session_id = e.session_id AND r.rod_index = 1);
UPDATE public.session_events e SET rod_index = 0
  FROM public._bak_267_rod_index b WHERE e.id = b.id;
ALTER TABLE public._bak_267_rod_index ENABLE ROW LEVEL SECURITY;   -- no policies: service role only
```

Report the row count. Sessions with no `session_rods` rows (the phone's) are untouched.

## Task 3 — a catch is placed where it was logged

Live events are saved with no position; a catch is only placed on the track if it is edited later
(F7: "0/2 catches located").

- `useSessionTrailRecorder` exposes `lastFix(): { latitude, longitude, accuracy, timestamp } | null`:
  the newest point the recorder has seen (kept or not), or `null` if none in the last **2 minutes**
  or its accuracy is worse than **50 m**. Do not start a second geolocation watch.
- Every live flow that writes a `session_events` row adds `latitude`, `longitude` and
  `gps_accuracy` from `lastFix()` when it is non-null, and leaves them NULL otherwise.

## Task 4 — species in the canonical spelling

The live catch form offers "Rainbow"; everything else (the phone app, "Brown Trout", "Brook
Trout", the canonical vocabulary) uses the full name.

- `CatchFlow.tsx` `SPECIES_BY_VENUE`: `"Rainbow"` → `"Rainbow Trout"` in both lists.
- `CatchEditForm.tsx`: the default (`initialSpecies`, line 77) and its species chips use the same
  list as the live form (`Rainbow Trout`, `Brown Trout`, `Brook Trout`, `Tiger Trout`, `Blue Trout`,
  `Grayling`, `Sea Trout`, `Salmon`, `Other`), so an edit never rewrites a species into a short form.
- Migration (data):

```sql
-- 267: short species names from the web form (and the phone before May).
CREATE TABLE IF NOT EXISTS public._bak_267_species AS
  SELECT id, species FROM public.session_events
  WHERE species IN ('Rainbow', 'Brown', 'Brook', 'Tiger', 'Blue');
UPDATE public.session_events e SET species = CASE b.species
    WHEN 'Rainbow' THEN 'Rainbow Trout' WHEN 'Brown' THEN 'Brown Trout'
    WHEN 'Brook' THEN 'Brook Trout' WHEN 'Tiger' THEN 'Tiger Trout' WHEN 'Blue' THEN 'Blue Trout' END
  FROM public._bak_267_species b WHERE e.id = b.id;
ALTER TABLE public._bak_267_species ENABLE ROW LEVEL SECURITY;
```

Report the row count per old spelling.

## Task 5 — weather from the moment the session screen opens

`ActiveSessionShell` polls weather every 10 minutes, but not when it opens, so the first event after
opening the app has no weather (F8: both catches, logged first after a page load, have none; the
lost fish logged seconds later has it).

- In the 10-minute repoll effect (around line 110), call
  `pollSessionWeather(sessionId).then((s) => s && setLatestWeather(s))` **once immediately** when
  the effect starts, then keep the interval as it is.

## Verify

1. Grep the deployed source for: `pattern: f.name` (or equivalent) in `DiaryNew.tsx`; `name` handled
   in `normaliseFliesOnCast`; `rod_index: activeRodIndex` in each live flow; `lastFix` in the
   recorder and the flows; `"Rainbow Trout"` in `SPECIES_BY_VENUE`; the immediate `pollSessionWeather`.
2. Migration counts reported for both backups.
3. In the browser, a new session (any account the owner agrees to; not a Home session, F2): the
   catch form shows the wizard's flies; saving a catch writes **no** `change` event; the catch row has
   `rod_index 0`, a `latitude`, species `Rainbow Trout`, and `event_temp` set.
4. **Publish.** Master then re-runs `python scripts/tools/pwa_e2e_tour.py --only diary` against the
   published site; its five checks above must pass.

## Rollback

Revert the code commit. The data changes are kept in `_bak_267_rod_index` and `_bak_267_species`;
to undo them:

```sql
UPDATE public.session_events e SET rod_index = b.rod_index FROM public._bak_267_rod_index b WHERE e.id = b.id;
UPDATE public.session_events e SET species  = b.species   FROM public._bak_267_species  b WHERE e.id = b.id;
```
