# 264 — the PWA's venue advice comes from `get-venue-advice`

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** the single-advice-service decision (Nick, 2026-12-07). 262 and 263 made
`get-venue-advice` the service: sourced weather rules, venue sections, tactical plan, river
readings, Claude text under the 247 quota; the RN app will read it too. The PWA still asks
`get-ai-advice-v2`, which reads none of the rules, and falls back to `get-fishing-advice` (v1).

What the PWA does today (mapped from the source at `1dd25d6`):

- `Dashboard.handleAdviceRequest` → `getFishingAdvice(venueName, …)` → `get-ai-advice-v2`, with
  `get-fishing-advice` as fallback. It has the venue's `venue_id` (from `VenueSearch`) but sends
  only the name.
- `Results.tsx` renders from v2: `advice` (markdown), `prediction.rod_average`,
  `prediction.methods/flies/spots`, `tactical` (diary network), `personal`, `confidence`,
  `season`, `weather`, the archetype banner.
- **Bug:** when the v1 fallback runs, Dashboard stores the advice text as a string but Results reads
  `state.advice.advice`, so the advice card is empty.
- **Bug (233):** a saved query keeps only `advice_text` and a weather blob, so a reopened query
  shows the text and nothing else.

`get-venue-advice` has none of: the rod average, top methods, the diary-network section, the
personal section, the Home/archetype path, "did you mean" suggestions, or saving the query. This
prompt keeps every one of them; it moves only what `get-venue-advice` does better.

**Decisions in this draft** (change before applying if any is wrong):
1. Venue advice text and sections come from `get-venue-advice`.
2. The rod average, top methods, diary-network, personal and confidence sections stay with v2,
   asked for in a new `sections_only` mode: no Claude call, no quota, no saved query.
3. **Home** (River / Stillwater) stays entirely on v2 for now.
4. The query is saved by `get-venue-advice`, with the whole answer, so reopening shows the card.
5. The v1 fallback is removed: an error shows an error.

## Rollback switch

In `src/services/adviceService.ts`:

```ts
// 264: venue advice from get-venue-advice (+ v2 sections_only). false = the pre-264 path, exactly.
export const VENUE_ADVICE_V5 = true
```

The client chooses with it. The server changes below are additive and unused when it is false.

## Task 1 — migration

```sql
-- 264: the whole structured answer, so a reopened query shows the full card (review item 233).
alter table public.queries add column if not exists advice_json jsonb;
```

## Task 2 — `get-venue-advice`: suggestions and saving (server)

In `supabase/functions/get-venue-advice/index.ts`, behind a new `const SAVE_QUERY_V5 = true`
(false = today's behaviour):

- **Venue not found:** instead of `404 {error:'Venue not found'}`, call the same RPC v2 uses,
  `sb.rpc('suggest_venues', { q: <venue_name or venue_id as sent>, lim: 5 })`, and return
  `422 { error: 'venue_not_found', message: <v2's message text>, submitted, suggestions: [{venue_id, name}] }`
  (the shape v2 returns today, so the PWA's "did you mean" UI works unchanged). If the RPC errors,
  log it and return the same 422 with `suggestions: []`.
- **Save the query:** accept `save_query: true` in the body. After the response object is complete
  (whether it came from the cache or was just built), when `save_query` is true, insert one
  `queries` row: `user_id: auth.user.id`, `venue: venue.name`, `query_date: date`,
  `advice_text: structured.prose ?? structured.read_text ?? ''`,
  `weather_data: structured.weather`, `advice_json: structured`; select its `id` and return it as
  `query_id` **on this response only**. The row and the id are per user, so they are never written
  into `query_cache` (the cached object stays the same for everyone). A failed insert is logged and
  the advice is returned without `query_id`.

## Task 3 — `get-ai-advice-v2`: a `sections_only` mode (server)

In `supabase/functions/get-ai-advice-v2/index.ts`, accept `sections_only: true`. When set:

- skip Step 5 entirely (no Claude call, no `ensureAiQuota`, no fallback text),
- skip Step 6 (no `queries` insert),
- return the same JSON as today with `advice: null` and `queryId: null`; every other field
  (`prediction`, `tactical`, `personal`, `confidence`, `season`, `reportCount`, `sessionCount`,
  `weather`, `tier`) as computed today.

`sections_only` with the Home pseudo-venue is rejected `400` (Home keeps its full v2 path). Nothing
else in v2 changes.

## Task 4 — the client (`adviceService.ts`, `Dashboard.tsx`, `Results.tsx`)

When `VENUE_ADVICE_V5` is true and the venue is a real venue (not `__home__`):

1. `Dashboard.handleAdviceRequest` sends the venue's **`venue_id`** (it already has it) and calls,
   in parallel:
   - `get-venue-advice` `{ venue_id, date, include_prose: true, save_query: true }`
   - `get-ai-advice-v2` `{ venue_name, target_date, user_id, sections_only: true }`

   No `get-fishing-advice` fallback. A 422 `venue_not_found` from `get-venue-advice` shows the
   existing "did you mean" alert and chips. Any other failure of `get-venue-advice` shows the
   existing error alert. A failure of the v2 call only hides the sections it supplies.
2. `Results.tsx` renders, top to bottom:
   - **Header and weather bar** from `get-venue-advice.weather`: air temperature `temp_avg_c` °C;
     wind `wind_mean_ms × 2.23694` mph (rounded) from `weather.engine_bands.wind_dir_sector`; rain
     `precip_mm` mm; cloud `cloud_cover_pct` %; and **"Water ~{water_temp_c} °C (estimate)"** when
     present. When `forecast_available` is false, show `forecast_note` instead of the bar.
   - **Advice text:** `prose` as plain paragraphs. When `prose` is null, show `prose_note`
     (e.g. the daily-limit message) in its place.
   - **Read of the day:** `read_text`.
   - **Tactical plan:** `tactical_plan` rows (label, rig, flies, where, why) as a time-window table
     or cards.
   - **Predicted rod average, Top Methods, Diary Network Intelligence, Your Performance,
     Data Confidence:** exactly as today, from the v2 `sections_only` response.
   - **Top flies:** `venue_flies` (name `n`, rating `r`), first 12. **Best spots:** `top_spots`.
     These replace `prediction.flies` / `prediction.spots`.
   - **Hatches this month:** `monthly_hatches` (species, family, time of day), and
     `monthly_narrative` when present.
   - **River:** for river venues, `river_conditions` (level/flow, trend, advice text, gauge name
     and date), or `river_note` when there are none.
   - **Venue notes:** `venue_tips` (title, content).
   - Footer: "Data as of {slice_built_at date}" when present.
3. **Order Flies** takes its list from `venue_flies` (map `n` → `{ fly: n }`).
4. **Reopening a saved query** (`handleViewQuery`): when the row has `advice_json`, render the
   card from it exactly as in step 2 (the v2 sections are not stored, so they are omitted on a
   reopened query). When `advice_json` is null (older rows), show today's text-only view.
5. **Home** (`__home__`): unchanged, the full v2 path.

When `VENUE_ADVICE_V5` is false, the client behaves exactly as before 264.

## Verify (done from master after Lovable applies this)

1. Grep the deployed source for `VENUE_ADVICE_V5 = true`, `SAVE_QUERY_V5`, `sections_only`,
   `suggest_venues` in get-venue-advice, `advice_json`, `save_query`.
2. Server, signed in (test account):
   - `get-venue-advice {venue_name:'Grafam Water'}` → 422 with a Grafham Water suggestion.
   - `get-venue-advice {venue_id:'AW-GRAFHAM', save_query:true, include_prose:false}` → 200 with a
     `query_id`; the `queries` row has `advice_json.schema_version = 3`. A second identical call is
     a cache hit, and its `query_id` differs (one row per ask).
   - `get-ai-advice-v2 {venue_name:'Grafham Water', sections_only:true}` → `advice: null`,
     `prediction.rod_average` present; `ai_usage_daily` for `get-ai-advice-v2` unchanged; no new
     `queries` row.
   - No auth → 401 on both.
3. In the browser (Lovable; I cannot check screens): Grafham advice shows every section in step 2,
   with the water estimate labelled as an estimate; reopening it from Recent Queries shows the same
   card minus the v2 sections; Home (River) still works; "Grafam Water" offers Grafham Water.

## Rollback

Set `VENUE_ADVICE_V5` to `false` in `src/services/adviceService.ts`. The server changes are then
unused (a `save_query` nobody sends, a `sections_only` nobody asks for); `SAVE_QUERY_V5 = false`
restores get-venue-advice's 404 exactly.
