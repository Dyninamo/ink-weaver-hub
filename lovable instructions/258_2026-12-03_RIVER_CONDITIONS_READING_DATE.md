# 258 — `get-river-conditions`: return the date of each reading

**Date:** 2026-12-03
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** `project_documentation/code_opus/OVERNIGHT_FOLLOWUPS.md` §21. The function
returns a gauge's latest value without its date, so an app can't tell a reading from
today from one that is days old (River Itchen → Abbey Mill was 5 days behind on
2026-12-02). Read from the mirror at `388a1d9`, after 256.

One file: `supabase/functions/get-river-conditions/index.ts`. **One task.** Do not
change any other function, table, migration or PWA page. The gauge choice, the 256
live fallback, the inference and the advice text stay exactly as they are.

## Why only the date

A sample of 150 river venues on 2026-12-03: of the 79 answered from EA, 66 had
today's reading, 8 came from the live feed and 5 were 2 days old; none was older.
Choosing a different gauge when one is behind isn't worth the complexity on those
numbers. Showing the date is honest whatever the gauge.

## Task 1 — add `latest_date` to the `level` and `flow` objects

Every series summary already carries `latest_date` (`fetchEASeries`,
`fetchFloodMonSeries`, the NRW fetch). The response drops it. In the response's
`river_conditions` object, add it to both:

```ts
      ...(chosen.level && {
        level: {
          latest: chosen.level.latest_value,
          latest_date: chosen.level.latest_date, // prompt 258: "YYYY-MM-DD", the day of the latest reading
          unit: chosen.level.unit ?? "m",
          delta_7d: chosen.level.delta_7d,
          trend: trendOf(chosen.level.delta_7d, chosen.level.latest_value, "level"),
        },
      }),
      ...(chosen.flow && {
        flow: {
          latest: chosen.flow.latest_value,
          latest_date: chosen.flow.latest_date, // prompt 258
          unit: chosen.flow.unit ?? "m³/s",
          delta_7d: chosen.flow.delta_7d,
          trend: trendOf(chosen.flow.delta_7d, chosen.flow.latest_value, "flow"),
        },
      }),
```

Nothing else in the response changes. Existing callers ignore the new field (the RN
diary reads it in a separate change; the PWA does not call this function).

## Reply checklist (fill in every line)

- [ ] The two `latest_date` lines added; nothing else in the file changed (paste the diff)
- [ ] Function deployed
- [ ] Response log written to `lovable instructions/responses/258_response.md` (protocol 128)

---

## Verify (master side, after the reply — don't trust the apply log)

1. Pull `ink-weaver-hub`; the diff of `get-river-conditions/index.ts` is the two lines.
2. Signed in (test account), call with `{ "venue_name": "River Itchen", "lat": 51.063,
   "lon": -1.318 }`: `level.latest_date` is a `YYYY-MM-DD` string. Repeat for an NRW
   venue (`{ "venue_name": "Llandetty", ... }` from venues_new) and Royalty Fishery
   (`50.737, -1.777`, live feed): each carries a date.
3. No `Authorization` header → 401 (unchanged).
4. Then the RN diary: add `latest_date?: string` to `level`/`flow` in
   `FishingDiary/src/lib/riverConditions.ts`, and in `AdviceQuery.tsx` show
   "as of <d Mon>" after the level when the date is before today.
