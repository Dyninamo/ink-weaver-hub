# 311 — response (APPLIED; unit tests only, nothing called live)

**Date:** 2026-12-11. Commit: `ed1becb`. The header said "not sent"; applied because Nick uploaded it.

## Files changed

- `supabase/functions/get-venue-advice/index.ts` — `FLY_LISTS_V7` (cache suffix `-f7`).
- `supabase/functions/_shared/fly_lists.test.ts` — new (Deno).
- `fly_lists.ts`, `plan_engine.ts`, `plan_engine_cases.json` — master's, untouched.

## Migration `0055_311_fly_month_rank.sql`

Exactly the SQL in the prompt. The table is empty until master publishes it.

## Question 1 — other readers of `fly_water_type_monthly`

- `src/services/flyService.ts`, two reads, both used by the diary's fly picker (`FlyPicker.tsx`): one marks each catalogue fly with this month's grade, the other marks search matches. Neither shows a top-flies list on its own, but the picker orders by that grade.
- `ask-ghillie` only mentions the table in a comment; it does not read it.
- `admin-upsert` lists it as an upload target.

## Tests

- `fly_lists.test.ts` 2/2, including the exact `['alex', 'Damsel Nymphs', 'Local Special']` case.
- `plan_engine.test.ts` 81/81 on the updated cases.
- Vitest 255/255.

## Done differently

- **Cache key:** added `-f7`, so a cached answer from before the change is not served.
- **Bans** are read only when `PLAN_ENGINE_V6` is on (they come from `venue_plan_facts`).
- **The 309 `fly_water_type_monthly` read is kept** as the fallback for a cell with no rank rows (step 5).
- **`fly_recommendations`** are re-numbered 1..n after the filter.
- **A failed catalogue read** is logged and treated as an empty catalogue for that call (flies are then judged by the rank rows alone), and is retried on the next call.

Credits used by prompts 310 and 311 together: about 28
Credits remaining: 39.41
