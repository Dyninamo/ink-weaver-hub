# 314 response — Remove the advice caches; sea-level pressure

**Status:** APPLIED 2026-12-11. Both functions deployed. Unit tests only; nothing called live.

## Files changed
- `supabase/functions/get-venue-advice/index.ts` — cache read (`readCache`, `cachedOld`, `cachedNow`), cache write (sweep + upsert), `cacheKey` and `keySuffix` removed. Every call builds the answer. The build count (`get-venue-advice-build`, 200/day) now runs on every call; the prose quota is untouched. `SAFE_CACHE_V7` kept: it still guards the length/date checks and exact-name matching.
- `supabase/functions/get-venue-advice/pressure.ts` (new) — `classifyPressure`, `advicePressure(day)` (reads `pressure_msl_hpa`, `Math.round`).
- `supabase/functions/ask-ghillie/index.ts` — cache lookup removed; `cached_until` written as NULL; the user prompt's date line is `dateLine(date)`.
- `supabase/functions/ask-ghillie/logic.ts` — `findCacheHit` removed; `longDate` / `dateLine` added; system prompt gains "Write dates as an angler would ('Sunday 20 December'), never as 2026-12-20."
- `supabase/functions/ask-ghillie/logic.test.ts`, `src/lib/prompt314.test.ts` (new).
- `AGENTS.md`, `supabase/functions/AGENTS.md`, `roadmap.md`.

## Migration (`0058_314_clear_venue_advice_cache`)
```sql
DELETE FROM public.query_cache WHERE cache_key LIKE 'venue-advice-%';
```
42 rows before (all of them `venue-advice-%`); the table is now empty and kept.

## Does anything else use `query_cache`?
No. After this prompt no edge function, app code, database function or scheduled job reads or writes it. It is named only in `src/integrations/supabase/types.ts` (generated), old migrations and the two `AGENTS.md` files. It can be dropped in a later prompt.

## Pressure
- MET Norway path: `pressure_msl_hpa` (the day is refused when that is null, as before with the surface figure).
- Open-Meteo path (past days): asks for and reads `pressure_msl_mean`.
- `pressure_surface_hpa` stays in `metno.ts`, unused by advice.

## Tests
- Vitest: 281/281 (7 new in `prompt314.test.ts`: 1012/966 → 1012 `medium`; no `query_cache` / `cacheKey` in get-venue-advice; `cached_until` appears once in ask-ghillie, as `null`; date line matches the regex).
- Deno `ask-ghillie/logic.test.ts`: 4/4 (cache-hit test replaced by the date-line test).

## Done differently
- The written-out date is also used in the system prompt's advice block and in the closure line ("closed to fishing on Sunday 20 December 2026"), not only the user prompt's `Date:` line: the closure line was where the answer picked up the ISO date. The `(month)` suffix is dropped because the month is in the date.
- The build count sat inside `if (SAFE_CACHE_V7)`; it is now outside, so it applies to every call whatever the constant says.
- `ask-ghillie` no longer returns `cached: true` (it never will); the field is simply absent, as on any fresh answer before.
- Cost note: a Ghillie question about a venue now makes a full advice build each time (no paid text), counted against the asker's 200 builds a day.
- `deno check` reports one error in `_shared/env.ts` (an `override` modifier) that was there before this prompt; deploy is not affected.

**Credits used by this prompt:** about 3
**Credits remaining:** not visible
