# 259 response — `get-venue-advice`: wind banded in m/s, shown in mph

**Date applied:** 2026-12-07
**Status:** applied and deployed. Signed-in runtime check NOT RUN (no signed-in preview user).

## What changed

One function file: `supabase/functions/get-venue-advice/index.ts`.

1. `fetchWeather` URL: `daily=` now includes `wind_speed_10m_mean` (kept `wind_speed_10m_max`); `&wind_speed_unit=ms` appended.
2. `classifyWind` replaced verbatim with the prompt's m/s version (calm < 2, light < 5, moderate < 8, strong).
3. `windMph` line replaced by `windMeanMs` / `windMaxMs` (verbatim); `wind_max_mph` field replaced by `wind_mean_ms` and `wind_max_ms` (verbatim); `bands.wind` is `windMeanMs == null ? null : classifyWind(windMeanMs)`.
4. `const MPH_PER_MS = 2.23694` added after `classifyWind`. Prompt line now reads
   `wind <mean> mph, up to <max> mph (<band>)`. Null guards (my choice): mean null → `wind unknown`; max null → the `, up to …` part is omitted.
5. `wind_max_mph`: none left in the file, or anywhere else in `src/` or `supabase/`.

Temperature, pressure and precipitation bands untouched. No other function, table, migration or PWA page changed.

One addition outside the function: `src/lib/venueAdviceWindBands.test.ts`, a 4-case regression test that reads `classifyWind` out of the function source and checks the band edges (0/1.9 calm, 2/4.9 light, 5/7.9 moderate, 8/20 strong). Remove it if unwanted.

## Verification ran

- `grep -n "wind_speed_unit=ms"` → line 42 (the URL). `grep -n "wind_max_mph"` → nothing.
- Deployed: `get-venue-advice`, submitted source SHA-256 `41a0829040cd8ccffb5ea79e1704cb9508eab512fcea62d809d391f3981004d4`.
- Open-Meteo called directly with the new URL for 52.3, -0.32 (near Grafham), 2026-12-08: HTTP 200, `daily_units` report `m/s` for both wind fields, `wind_speed_10m_mean = 3.49`, `wind_speed_10m_max = 4.80` (mean below max; would band `light`, text "wind 8 mph, up to 11 mph"). This is the upstream only, not the function.
- `bunx vitest run src/lib/venueAdviceWindBands.test.ts`: 4 passed.
- No credentials: `401 {"error":"Missing bearer token"}`.
- **Runtime, Grafham Water for tomorrow, signed in: NOT RUN.** No user was signed in to the preview, so the call stopped at 401. The weather block, `bands.wind` and the mph advice text from the live function are unverified.

## Things Claude Code should know

- `query_cache` held no unexpired `venue-advice-%` rows at deploy time, so no cached response with the old `wind_max_mph` shape is being served.
- `bands.wind` can now be `null` (mean missing). The three pattern-matching blocks compare `cv === weather.bands.wind`, so a null simply matches nothing.
- `breezy` is no longer produced; `light` now is.
