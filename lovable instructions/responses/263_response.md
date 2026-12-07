# 263 — response

**Prompt:** `263_2026-12-07_VENUE_ADVICE_PROSE_FACTS_AND_ENGINE_BANDS.md`
**Status:** applied and deployed 2026-12-07 with `PROSE_FACTS_V4 = true`. Signed-in runtime checks run by Lovable (owner's session) and passed for the three December days below. The master-side comparison with the engine's own functions is **not done** (master's to run). The `PROSE_FACTS_V4 = false` path was **not run live**.

## Changes

One function file: `supabase/functions/get-venue-advice/index.ts`.

- **Switch:** `const PROSE_FACTS_V4 = true` with the prompt's comment, under `ADVICE_V3` (line 17).
- **Task 1:** `daylightHours`, `daylightBand`, `windDirSector` added verbatim after `cap`. The three entries (`daylight_band`, `wind_dir_sector`, `temp_rain`) are spread into `engineBands` only when `PROSE_FACTS_V4`; the existing six entries are untouched. Effects filter is the prompt's line. `engine_bands: engineBands` added to `weather` beside `rule_bands`, only when `PROSE_FACTS_V4` (the key is absent, not null, when the switch is false).
- **Task 2:** in `buildProsePrompt`, `if (PROSE_FACTS_V4) { the prompt's lines } else { the old Weather: line, unchanged }`. `Sunrise` line and everything after it kept. `mph` kept. `Condition advice:` now reads `<type> <value>: flies→…` when the switch is on. The closing sentence is added directly after "Use only the flies named…", so it sits inside the existing `ADVICE_V3` block.
- **Task 3:** `-p4` appended after `-v3`. 6-hour expiry unchanged.
- No response field removed or renamed. Nothing from 259–262 changed otherwise. No other project file changed.
- **Added (new file, not asked for):** `src/lib/venueAdviceEngineBands.test.ts`, 4 tests of the daylight band edges (9 / 12 / 15), the polar 24 h / 0 h cases, a UK midwinter and midsummer day, and the 8 wind sectors. It reads the helpers from the function source. 15/15 venue-advice tests pass. Say if you want it removed.
- `AGENTS.md`: the `ADVICE_V3` rollback rule now also names `PROSE_FACTS_V4`.

Deployed source SHA-256: `b6734af2cbdfd3b513676a3fe57f3d8d852e9326c6071f3115b440ac93068ddb`. Build OK.

## Verify (Lovable's run, 2026-12-07 ~21:00 UTC, owner's session)

1. Source holds `PROSE_FACTS_V4 = true` (17), `daylightHours` (95), `windDirSector` (111), `temp_rain` (337, 422), `engine_bands` (535), `Air temperature (not water)` (666), `-p4` (226).
2. No auth → 401. Wrong token → 401.
3. Signed in, `include_prose: false`, all 200, no `-p4` cache row existed before:

   | Venue (type) | Date | daylight_band | wind_dir_sector | temp_rain | The 263 effects in `weather_effects` |
   |---|---|---|---|---|---|
   | PP-R-MONNOW-ABBEY-DORE (5) | 2026-12-11 | Short | W (289°) | Cool+Dry | `temp_rain = Cool+Dry` (−0.2988, first) and `wind_dir_sector = W` (+0.2124) |
   | YT-CRAVEN-FISHERY (3) | 2026-12-14 | Short | W (283°) | Cold+Light | `wind_dir_sector = W` (+0.2095) |
   | AW-GRAFHAM (2) | 2026-12-12 | Short | SE (127°) | Cold+Dry | none, as expected (no rows for type 2); `weather_effects` is empty |

   Daylight and sector were recomputed in Python from the same formula and the returned direction (7.59 h, 7.14 h, 7.51 h): all three match. **This is my own copy of the formula, not master's `pattern_discovery.py`.** That comparison is still master's.
   Abbey Dore's full effects list (5): `temp_rain`, `day_type`, `temp_band`, `wind_band`, `wind_dir_sector`.
4. With prose, Abbey Dore 2026-12-11 (one paid Claude call, 5.4 s, 1,143 characters, `prose_note: null`): no "pressure", no heading, bullet or bold; the only temperature quoted is "The estimated water temperature of 7.6°C", equal to `weather.water_temp_c = 7.6` (air mean was 7.7). It also says "light 7 mph westerly wind".

## Things to know

- **Daylight effects cannot show in December.** The table has no `Short` row; the five daylight rows are `Medium`, `Long`, `Very long` on water types 3 and 5. A matching daylight effect is **not verified** (needs a spring or summer date, beyond the forecast range now).
- `temp_rain = Mild+Dry` (type 7) and `wind_dir_sector = SW` (type 7) were not exercised.
- `weather_effects` is still capped at 6 per response, so on a day with many matches a 263 effect can be cut off. Abbey Dore had 5.
- The prompt's example says 7 °C is "cold" to the rules. In the deployed `ruleTemp` (261: 6 / 12 / 16) 7 °C is `cool`; the old and new bands differ elsewhere (e.g. 5 °C: old `cool`, rule `cold`). Nothing changed for this.
- The closing sentence only goes out when `ADVICE_V3` is true as well, because that is where "the existing last line" lives.
- The 26 unexpired pre-263 cache rows (no `-p4`) no longer match and expire within 6 hours.

## Not checked

- `PROSE_FACTS_V4 = false`.
- Master's engine functions against `engine_bands`.
- A day with a water-temperature band or a river state in the prose facts (none of the three days produced one).
- A venue with no latitude or a day with no wind direction (the two null branches).
