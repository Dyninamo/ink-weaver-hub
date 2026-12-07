# 262 — response

**Prompt:** `262_2026-12-07_VENUE_ADVICE_ONE_SERVICE.md`
**Status:** applied and deployed 2026-12-07 with `ADVICE_V3 = true`. Signed-in runtime checks run by Lovable (owner's session) **before master pushed any data**: `venue_slices.advice` is null for every venue and `advice_tactical_plans` is empty, so `tactical_plan`, `venue_flies`, `top_spots`, `venue_tips` came back empty everywhere. Those sections are **not verified with data**. The `ADVICE_V3 = false` path was not run live.

## Changes

- **Task 1 — migration** `drizzle/migrations/0011_venue_advice_one_service.sql`, applied first attempt. The prompt's SQL, plus **two statements I added** before `enable row level security`:
  `revoke all on public.advice_tactical_plans from anon, authenticated;` and `grant all on public.advice_tactical_plans to service_role;`.
  Reason: this project's defaults otherwise hand anon/authenticated table privileges (as found in 252/255). Anon REST read of the table now returns 401 `permission denied`.
- **Task 2 — `supabase/functions/_shared/advice_templates.ts`:** created byte-for-byte from the prompt's code block.
- **Task 3:** imports added; `sliceResult` appended to the `Promise.all` (resolves `null` when `ADVICE_V3` is false); plan rows read after the archetype is known, with the `stillwater_small` fallback. The plan read runs only when `ADVICE_V3` is true. Added `console.error` if either read returns an error.
- **Task 4:** `riverResult` appended last in the `Promise.all`, prompt's code. **One addition:** a non-200 from `get-river-conditions` is also logged (`river fetch failed: HTTP <status>`); the prompt's snippet returned `null` silently for that case, against its own "do not swallow it". `riverConditions` / `riverNote` verbatim.
- **Task 5:** `wind_direction_10m_dominant` added to `daily=` and `wind_direction_deg` returned only when `ADVICE_V3`. `daily`, `monthData` and the response fields verbatim. The new fields are built in one object (`v3`) and spread after `prose`, so with `ADVICE_V3 = false` none of them exists. No existing field removed or renamed.
- **Task 6:** `if (includeProse && ADVICE_V3) { quota → Claude } else if (includeProse) { old gateway call, unchanged }`. Quota is consumed immediately before `callAnthropic`. Quota refused → `prose: null`, `prose_note: AI_QUOTA_EXCEEDED_MESSAGE`. Error **or empty text** → `prose: null`, `prose_note: 'Advice text unavailable right now.'`. Neither is cached (the 260 rule `!includeProse || structured.prose` already covers it). The system sentence moved to a `PROSE_SYSTEM` constant used by both paths (same text).
  `buildProsePrompt` adds, when `ADVICE_V3`: `Read of the day`, the first two plan rows, the first six `venue_flies` names, and "Use only the flies named in the data above; do not name any other fly."
- **Task 7a:** `airMeans` is chosen with `ADVICE_V3 ? <prompt's filter> : <261 line, unchanged>`.
- **Task 7:** `-v3` appended to the cache key after `-m2`. 6-hour expiry unchanged.
- Not changed: `requireUser`, 259 wind code, 260 cache rules, everything 261 added, every other function, table and PWA page.
- Also added: `src/lib/adviceTemplates.test.ts` (7 tests of the shared file: no "pressure" in any month, missing figures say nothing, seasons, archetype resolution, plan order / `n/a` / placeholders, fly filter). 34/34 project tests pass. `AGENTS.md` gained the `ADVICE_V3` rollback rule.

Deployed source SHA-256: `3b64404e40ece39ed5096c5bdab8ccd3fa5f66ae478393cfd926f1ddf6553f54`.

## Verify (Lovable's run, 2026-12-07 20:35 UTC, owner's session)

1. Source has `ADVICE_V3 = true` (line 14), `_shared/advice_templates.ts`, `get-river-conditions`, `consumeAiQuota(` with `'get-venue-advice'`, `-v3`. `ai.gateway.lovable.dev` appears once, inside `else if (includeProse)` (reached only when `ADVICE_V3` is false).
2. No auth → 401. Wrong token → 401.
3. Signed in, `include_prose: false`, all 200:
   - **AW-GRAFHAM, 2026-12-08:** `schema_version: 3`, `archetype: large_reservoir`, `forecast_available: true`. `read_text`: "Cold-water conditions. Grayling focus on rivers, slow-retrieve tactics on stillwaters. Heavy cloud cover will keep fish active throughout the day — classic buzzer / subsurface conditions. Light wind (9 mph from the WSW) — delicate presentation matters, fish can see you easily. Light rain (1.9 mm) — little effect." No "pressure". `wind_direction_deg: 250`. `river_conditions: null`, `river_note: null`.
     **`tactical_plan: []`, `venue_flies: []`, `top_spots: []`, `venue_tips: []`, `n_reports: null`, `slice_built_at: null` — no data pushed yet. NOT VERIFIED.**
   - **CS-ITCHEN, 2026-12-08:** `archetype: chalk_stream`; `river_conditions` deep-equals the direct `get-river-conditions` answer for the same venue and date (Abbey Mill, EA, `ea_hydrology`, 0.62 km, level 35.67 m dated 2026-11-27, steady). `river_note: null`.
   - **AW-GRAFHAM, 2027-01-06:** `forecast_available: false`, `forecast_note` set, `read_text: null`, `weather: null`. `tactical_plan: []` (empty table, so "still present" is not shown).
4. With prose, AW-GRAFHAM 2026-12-08: first call 5.0 s, `prose` returned, `prose_note: null`. Second identical call 0.19 s, same `generated_at` and prose (cache hit). `ai_usage_daily` for `get-venue-advice` shows `calls = 1` after both. One paid Claude call made.

## Things to know

- **The prose misread the temperature:** it said "With water temperature at 7.2°C". 7.2 is the air mean; the estimated water temperature was 8.2. The prompt line is `Weather: 7.2°C (cool)` with no "air" label and no water figure. It also opened with a markdown heading. Not changed (outside the prompt).
- The prose data still carries the pressure line (`pressure …hPa (…)`) from before; only the read of the day drops pressure, as asked.
- `read_text` is the same template for rivers and stillwaters, so the Itchen got "classic buzzer / subsurface conditions".
- If Open-Meteo throws (network error rather than a non-200), the function still returns 500, as before 262; `forecast_note`'s "or the weather service failed" covers only a non-200 answer.
- The 16 cached pre-262 answers (no `-v3` in the key) no longer match and expire within 6 hours.

## Not checked

- Any venue section or tactical plan with real data (waits on `push_venue_slices.py` and publishing `advice_tactical_plans`).
- Quota refusal and Claude failure paths (not forced).
- `river_note` for a river with no gauge or an unreachable one.
- `ADVICE_V3 = false`.
