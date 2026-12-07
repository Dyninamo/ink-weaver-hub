# 261 — response

**Prompt:** `261_2026-12-07_VENUE_ADVICE_MATCH_BY_CONDITION.md`
**Status:** applied and deployed 2026-12-07 with `MATCH_V2 = true`. Signed-in runtime check run by Lovable (owner's session) for Grafham Water and two rivers. Comparison with master's `advice_card.py` not done (master side). The `MATCH_V2 = false` path was not run live.

## Changes (one function file, `supabase/functions/get-venue-advice/index.ts`)

- **Rollback switch:** `const MATCH_V2 = true` with the prompt's comment, under the imports (line 8).
- **Task 1:** `ruleTemp`, `ruleRain`, `ruleWaterTemp`, `ruleLight`, `WATER_TEMP_MODEL`, `RIVER_TYPES`, `riverState`, `cap` added verbatim after `classifyPrecip`. `classifyTemp`, `classifyPrecip`, `classifyPressure` untouched.
- **Task 2:** `fetchWeather` — with `MATCH_V2`, `start_date` is the target minus 7 days and `cloud_cover_mean` is added to `daily=`. The existing `[0]` reads became `[i]`, where `i = MATCH_V2 ? d.time.length - 1 : 0`, so existing fields read the target day in both modes. The prompt's block is verbatim; `cloud_cover_pct`, `past_air_mean_c`, `precip_series`, `target_air_mean_c` are returned beside `bands` only when `MATCH_V2`.
- **Task 3:** `ruleBands` / `waterTempC` block verbatim after `const weather = weatherResult`.
- **Task 4:** the two queries are chosen with `MATCH_V2 ? <new> : <old line, unchanged>`. Other queries untouched.
- **Task 5:** `engineBands`, `engineMatch`, `ownFirst` verbatim (`engineBands` is `{}` when `MATCH_V2`/`ruleBands` is not set). Each of the three filters is `if (MATCH_V2 && ruleBands) { new } else if (weather) { old filter, unchanged }`. Condition-advice sort verbatim. Slices unchanged.
- **Task 6:** response `weather` gains `rule_bands`, `water_temp_c`, `cloud_cover_pct` when `MATCH_V2`.
- **Task 7:** `-m2` appended to `cacheKey` after the 260 part when `MATCH_V2`.
- One addition not in the prompt, type-only: a local `WeatherV2` type in `fetchWeather` so the handler type-checks. No runtime effect.
- Not changed: prose model and prompt, 259 wind code, 260 cache rules, existing response fields, every other function, table, migration and page.

Also added (outside the function, same pattern as 259's band test): `src/lib/venueAdviceRuleBands.test.ts`, 7 tests of the band edges and `riverState`, read from the function source. All pass, with the 4 wind tests.

Deployed source SHA-256: `92e0ba9d707ba0d419b3fdb099d14eef8cf433fa1fc5046c61b397234b28cbf8`.

## Verify

1. Source contains `MATCH_V2 = true`, `ruleWaterTemp`, `riverState`, `water_type_id.is.null`, `-m2`.
2. No auth → 401 `Missing bearer token`.
3. Signed in, `include_prose: false`, date 2026-12-11 (not asked for before), all 200:
   - **AW-GRAFHAM** (water type 2): air mean 7.5 °C, wind mean 3.7 m/s, rain 0 mm, cloud 61 %.
     `rule_bands` = temperature `cool`, wind `light`, rainfall `dry`, water_temp `null`, light `null`, river_state `null`. `water_temp_c` 8.4 (past air mean 8.8).
     `weather_effects`: 1 row, `wind_band = Light` (+0.1634, confidence 79, an all-water row).
     `condition_advice`: temperature/cool (1.2), wind/light (1.1), rainfall/dry (1.0) — each matches a `rule_bands` entry by type and value.
   - **CS-ITCHEN** (water type 4): air mean 7.7, wind 3.7, rain 0, cloud 76 %. `rule_bands` = cool, light, dry, water_temp `null`, light `overcast`, river_state `null`. `water_temp_c` 8.2. `precip_series` `[0,0,0,0,0.8,0.4,0.9,0]`. Effects: `wind_band = Light`. Advice: light/overcast (1.1), rainfall/dry, temperature/cool, wind/light.
   - **PP-R-MONNOW-ABBEY-DORE** (water type 5): air mean 8.5, wind 3.7, rain 0, cloud 90 %. `rule_bands` = cool, light, dry, `null`, `overcast`, `null`. `water_temp_c` 8.0. Effects: `temp_band = Cool` (own type, −0.2573), `wind_band = Light` (own type), `wind_band = Light` (all-water) — own type first. Advice as for the Itchen.
4. Bands against the card: **not done** (needs master's `advice_card.py`).

## Things to know

- **All-water fly rows now reach rivers.** With no venue-seasonal flies, the Itchen and Abbey Dore lists are filled from all-water condition rows and include stillwater patterns (Blob, Cat's Whisker, Booby-type lures, Buzzer, Diawl Bach). This follows Tasks 4 and 5 as written; nothing in the function filters all-water rows by river/stillwater.
- **The prose prompt still uses the old bands** (`weather.bands`), as instructed. So advice text can describe a day with the old band names while the matched rules use the new ones (e.g. 7 °C: old `cool`, new `cool`; 5 °C: old `cool`, new `cold`).
- **Engine variables with no day value never match:** `daylight_band`, `wind_dir_sector`, `moon_phase` rows are read but dropped, as `engineBands` has no entry for them.
- **`wt_condition_advice` query unchanged** (`limit(20)`, no order). The largest water types (3 and 5) hold exactly 20 rules, so the limit is at its edge; one more rule for those types could be cut off.
- **`airMeans` and missing temperatures:** in the prompt's block a day whose max and min are both `null` gives `(null + null) / 2 = 0`, which passes `Number.isFinite` and would count as 0 °C. Not seen in any call; applied verbatim.
- The response `weather` also carries `past_air_mean_c`, `precip_series`, `target_air_mean_c` (Task 2's return), beyond Task 6's three.

## Not checked

- `MATCH_V2 = false` behaviour (not deployed in that state).
- Card agreement (Verify 3 river-state/water-temp comparison and Verify 4).
- A day with a non-null `water_temp` band or `river_state`; none of the three calls produced one.
- Prose calls (none made; no paid AI call).
