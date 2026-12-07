# 264 — response

**Prompt:** `264_2026-12-07_PWA_ADVICE_FROM_GET_VENUE_ADVICE.md`
**Status:** applied and deployed 2026-12-07 with `VENUE_ADVICE_V5 = true` and `SAVE_QUERY_V5 = true`. Signed-in service checks and browser checks run by Lovable (owner's session) and passed, with the limits listed under "Not checked". Neither switch was run live set to `false`.

## Changes

- **Task 1 (migration):** `drizzle/migrations/0012_queries_advice_json.sql`, the prompt's SQL unchanged. `queries.advice_json jsonb` exists. No policy or grant changed.
- **Task 2 (`supabase/functions/get-venue-advice/index.ts`):**
  - `const SAVE_QUERY_V5 = true` (line 20), under `PROSE_FACTS_V4`.
  - Venue not found: with the switch on, `sb.rpc('suggest_venues', { q: <venue_name or venue_id as sent>, lim: 5 })` and `422 { error: 'venue_not_found', message, submitted, suggestions: [{venue_id, name}] }`. `message` is v2's text, copied. An RPC error is logged and the same 422 goes out with `suggestions: []`. With the switch off, the old `404 {error:'Venue not found'}` line is unchanged.
  - `save_query: true`: a `respond()` helper wraps both exits (cache hit and freshly built). It inserts one `queries` row (`user_id`, `venue: venue.name`, `query_date: date`, `advice_text: prose ?? read_text ?? ''`, `weather_data: weather`, `advice_json: structured`) and adds `query_id` to that response only. The object written to `query_cache` is never touched by it. A failed insert is logged and the advice returns without `query_id`.
  - No response field removed or renamed; nothing from 259–263 changed.
- **Task 3 (`supabase/functions/get-ai-advice-v2/index.ts`):** `sections_only` read from the body (`sectionsOnly = sections_only === true`). Step 5 is skipped (`adviceText = null`: no Claude call, no `ensureAiQuota`, no fallback text), Step 6 is skipped, and the response is otherwise the same object, so `advice: null`, `queryId: null`. Home with `sections_only` → `400`. Nothing else in v2 changed.
- **Task 4 (client):**
  - `src/services/adviceService.ts`: `export const VENUE_ADVICE_V5 = true` (line 5); `getVenueAdviceV5(venueId, venueName, date)` sends both calls in parallel with the prompt's bodies; a 422 `venue_not_found` raises the existing `VenueNotFoundError`; any other `get-venue-advice` failure raises `AdviceServiceError`; a failed sections call leaves `sections: null`. No `get-fishing-advice` call on this path. `getFishingAdvice` / `getAdviceV2` / `getBasicAdvice` are unchanged and still used when the switch is false, and for Home.
  - `src/pages/Dashboard.tsx`: real venue + switch on → `getVenueAdviceV5` with the `venue_id`; Home falls through to the old code. `handleViewQuery`: a row with `advice_json` opens the full card; a row without it opens today's text-only view.
  - `src/pages/Results.tsx`: with a `get-venue-advice` answer it renders, top to bottom: weather bar (air °C, wind mph "from <sector>", rain mm, cloud %, "Water ~x °C (estimate)") or `forecast_note`; advice text as plain paragraphs or `prose_note`; Read of the Day; Tactical Plan (one card per row); Predicted Rod Average, Top Methods, Diary Network Intelligence, Your Performance, Data Confidence from the sections call; Top Flies (`venue_flies`, first 12, with rating); Best Spots (`top_spots`); Hatches This Month (+ narrative); River (level/flow, trend, advice, gauge and reading date) or `river_note`; Venue Notes; "Data as of …". Order Flies takes `venue_flies` (`n` → `{ fly: n }`).
  - To put the five v2 sections in the new order without copying them, their JSX in `Results.tsx` was moved into named constants. The pre-264 layout is assembled from the same constants in its old order; its markup is unchanged.
- **Added (not asked for):** `src/services/adviceService.test.ts`, 4 tests (m/s → mph rounding; `venue_flies` → Order Flies list). Say if you want it removed.
- `AGENTS.md`: two rules (the two switches as the rollback; a saved query's row and id never enter `query_cache`).

Deployed source SHA-256: `get-venue-advice` `5afdcf1a55330d7ab8776f89d19d831b69558e319a625c6b85690b6afdf071a1`; `get-ai-advice-v2` `177e814b98e1630771d9b6c25d4172ae7dac6a323e610cca25b6e0313c970e64`. Build OK. 48/48 tests pass.

## Verify (Lovable's run, 2026-12-07 ~21:18–21:22 UTC, owner's session)

1. Source: `VENUE_ADVICE_V5 = true` (adviceService.ts 5); `SAVE_QUERY_V5` (get-venue-advice 20, 223, 273); `sections_only` (v2 299–301, 326, 1199, 1242; adviceService.ts 347); `suggest_venues` in get-venue-advice (281); `advice_json` (get-venue-advice 239; Dashboard.tsx 208); `save_query` (get-venue-advice 223; adviceService.ts 343).
2. Server, signed in:
   - `get-venue-advice {venue_name:'Grafam Water'}` → **422**, `submitted: "Grafam Water"`, suggestions: Grafham Water (AW-GRAFHAM) first, then Bewl, Alton, Kielder, Rutland.
   - `get-venue-advice {venue_id:'AW-GRAFHAM', date:'2026-12-13', save_query:true, include_prose:false}` → **200**, `query_id 5055b41a-…`, row has `advice_json.schema_version = 3`. Second identical call → 200, same `generated_at` (cache hit), `query_id be6d535a-…` (differs). The same call without `save_query` → 200 with no `query_id` key.
   - `get-ai-advice-v2 {venue_name:'Grafham Water', sections_only:true}` → **200**, `advice: null`, `queryId: null`, `prediction.rod_average = {predicted 1.7, range [1, 2.9], LOW}`. `ai_usage_daily` had no `get-ai-advice-v2` row before or after. `queries` count went 15 → 17 across this whole step: the two saves only.
   - `get-ai-advice-v2 {venue_name:'__home__', water_type_override:'river', sections_only:true}` → **400**.
   - No auth → **401** on both functions.
3. Browser (localhost preview, signed in):
   - **Grafham Water, 8 Dec:** two requests went out, with exactly the prompt's bodies. The card showed every section that had data: weather bar with "Water ~8.2 °C (estimate)", advice text (1,170 characters, plain paragraphs), Read of the Day, Tactical Plan (4 rows), Predicted Rod Average 2.0, Top Methods, Diary Network Intelligence, Your Performance, Data Confidence, Top Flies (12), Best Spots (12), Hatches This Month (2), Venue Notes (2), "Data as of 6 Dec 2026". Grafham is a stillwater, so no River section, and it has no `monthly_narrative`.
   - **Order Flies:** opened with the 12 venue flies (Booby, Buzzer, Snake, …).
   - **Reopened from Recent Queries:** the same card (water estimate, Read of the Day, Tactical Plan, Top Flies, Venue Notes present) and none of the five v2 sections.
   - **"Did you mean":** the search only ever sends a real `venue_id`, so the 422 cannot be produced from the screen. I returned a stubbed 422 for one request: the alert showed "Grafam Water" and a Grafham Water chip. The real 422 is the server check above.
   - **Home (River):** from that alert's "Use Home (River)" button, the full v2 path ran (one `get-ai-advice-v2` call, no `sections_only`) and the "Generic guidance" card rendered. Home was not opened from the search's own Home row.

## Not checked

- `VENUE_ADVICE_V5 = false` and `SAVE_QUERY_V5 = false` (the rollback) were not run live.
- A **river venue** in the browser: the River section (readings and `river_note`) is unexercised on screen.
- `forecast_note` (no forecast), `prose_note` (daily limit or Claude failure), a failed sections call, a failed `queries` insert, and a `suggest_venues` error: by reading the code only.
- A reopened **older** row (no `advice_json`): the code path is unchanged from before, not re-run.
- Sharing a saved query made by the new path (`ShareView` shows `advice_text`, now plain prose): not run.
- The published site: all browser checks were on the preview.

## Notes for master

- **Cost of the check:** one Claude prose call (`get-venue-advice` 2 → 3 today) and one Home archetype call (`get-ai-advice-v2` 0 → 1).
- **Rows left in the owner's Recent Queries by the check:** one Grafham Water (8 Dec, `cf52c66e-…`) and one Home (River). Four other rows my check made (two from Verify 2, two from a mistake in my test script that asked twice) were deleted by id.
- **One row per ask, including cache hits:** as specified. Every Get Advice press on the same venue and date adds a `queries` row.
- **Reopened card header:** shows venue and date but no season (season came from v2, which is not stored).
- **Existing fault, not changed:** the Order Flies sheet header reads "Grafham Water · Invalid Date". Results passes it the display date ("December 8th, 2026"), as it did before 264.
- `get-fishing-advice` is still deployed and is still the fallback when `VENUE_ADVICE_V5` is false.
