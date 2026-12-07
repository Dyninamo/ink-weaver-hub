# 263 — `get-venue-advice`: the advice text gets the right weather facts; three engine bands

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** the review of Lovable's responses (stage 3, 2026-12-07) and 262's response.
Since 262, `get-venue-advice` is the one advice service for both apps, so its written advice is
now the main text people read. Two faults:

1. **The advice text is given the wrong weather facts.** `buildProsePrompt` still sends the
   pre-261 bands (`weather.bands`: 4/10/16/22 °C, so 7 °C is "cool" in the text but "cold" to
   the rules), the air temperature with no "air" label, no water-temperature estimate, and
   pressure (the sourced rules hold no pressure rules: the research found no effect). In 262's
   own run Claude wrote "With water temperature at 7.2°C": 7.2 °C was the air; the water estimate
   was 8.2 °C. It also opened with a markdown heading.
2. **10 of the 43 engine effects can never match.** `pattern_weather_effects` holds rows for
   `daylight_band` (5), `wind_dir_sector` (3) and `temp_rain` (2), but `engineBands` computes none
   of the three, and the effects filter drops every interaction except `temp_wind`. 262 already
   fetches the wind direction, and the venue's latitude is known, so all three can be computed.

One file: `supabase/functions/get-venue-advice/index.ts`. Do not change any other file, the
shared templates, the response fields that exist today (only add fields), or anything 259–262 did
except where a task below says so.

## Rollback switch

Under the existing `ADVICE_V3` constant, add:

```ts
// 263: the advice text gets the rule bands, labelled air and water temperatures and no pressure;
// engine bands for daylight, wind direction and temperature+rain. false = the 262 behaviour, exactly.
const PROSE_FACTS_V4 = true
```

Everything below runs only when `PROSE_FACTS_V4` is true; keep the code it replaces and choose
with the switch, so `false` gives back today's function unchanged.

## Task 1 — three engine bands

They copy `analysis/pattern_discovery.py` on master exactly (same formula, same bands, same
names), so the function and the engine agree on every day. Add next to the other helpers:

```ts
// 263: as analysis/pattern_discovery.py compute_daylight_hours + DAYLIGHT_BANDS. Keep them equal.
function daylightHours(date: string, lat: number): number {
  const d = new Date(date + 'T12:00:00Z')
  const doy = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000)
  const decl = (23.45 * Math.sin((360 / 365 * (doy - 81)) * Math.PI / 180)) * Math.PI / 180
  const cosHa = -Math.tan(lat * Math.PI / 180) * Math.tan(decl)
  if (cosHa < -1) return 24
  if (cosHa > 1) return 0
  return Math.round(2 * Math.acos(cosHa) * 24 / (2 * Math.PI) * 100) / 100
}
function daylightBand(h: number) {        // low <= h < high
  if (h < 9) return 'Short'
  if (h < 12) return 'Medium'
  if (h < 15) return 'Long'
  return 'Very long'
}
// 263: as pattern_discovery._wind_dir_sector (8 sectors).
function windDirSector(deg: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.floor((deg + 22.5) / 45) % 8]
}
```

When `PROSE_FACTS_V4` is true, add three entries to `engineBands` (keep the existing ones):

```ts
      // 263
      daylight_band: venue.latitude != null ? daylightBand(daylightHours(date, venue.latitude)) : null,
      wind_dir_sector: weather?.wind_direction_deg != null ? windDirSector(weather.wind_direction_deg) : null,
      temp_rain: `${cap(ruleBands.temperature!)}+${cap(ruleBands.rainfall!.replace(' rain', ''))}`,
```

and in the weather-effects filter, let `temp_rain` interactions through as `temp_wind` already
is:

```ts
        (e.is_interaction !== true || e.variable === 'temp_wind' || (PROSE_FACTS_V4 && e.variable === 'temp_rain'))
```

Add the bands to the response's `weather` object, beside `rule_bands` (additive, for checking):
`engine_bands: engineBands`.

## Task 2 — the facts the advice text is given

In `buildProsePrompt`, when `PROSE_FACTS_V4` is true, replace the `Weather:` line with the lines
below (keep the `Sunrise` line and everything after it as it is). `rule_bands`, `water_temp_c` and
`cloud_cover_pct` are already on `data.weather` (261); `wind_direction_deg` is there since 262.

```ts
    // 263: rule bands (the ones the advice matched on), air labelled as air, the water estimate
    // on its own line, no pressure (the sourced rules hold none: no evidence it affects trout).
    const rb = (w.rule_bands ?? {}) as Record<string, string | null>
    const dir = w.wind_direction_deg == null ? '' : ` from the ${windDirSector(w.wind_direction_deg as number)}`
    prompt += `Air temperature (not water): mean ${w.temp_avg_c}°C, ${rb.temperature ?? 'band unknown'}\n`
    prompt += `Wind: ${w.wind_mean_ms == null ? 'unknown' : `${mph(w.wind_mean_ms)} mph mean`}` +
      `${w.wind_max_ms == null ? '' : `, up to ${mph(w.wind_max_ms)} mph`}${dir}${rb.wind ? ` (${rb.wind})` : ''}\n`
    prompt += `Rain: ${w.precip_mm ?? 0} mm (${rb.rainfall ?? 'unknown'})\n`
    if (w.cloud_cover_pct != null) prompt += `Cloud cover: ${Math.round(w.cloud_cover_pct as number)}%${rb.light ? ` (${rb.light})` : ''}\n`
    if (w.water_temp_c != null) prompt += `Estimated water temperature: ${w.water_temp_c}°C${rb.water_temp ? ` (${rb.water_temp})` : ''} (estimated from the past days' air, not measured)\n`
    if (rb.river_state) prompt += `River state: ${rb.river_state}\n`
```

`mph` is the helper already defined just above in the same function; keep it.

Also when `PROSE_FACTS_V4` is true:

- In the `Condition advice:` line, prefix each rule with its value as well as its type
  (`temperature cool: flies→…, methods→…`), so the text names the band the rule is for.
- After the existing last line ("Use only the flies named…"), add:
  `Air and water temperatures are different: quote a water temperature only from "Estimated water temperature", and say it is an estimate. Do not mention air pressure. Write plain paragraphs: no headings, no bullet points, no markdown.`

## Task 3 — cache key

When `PROSE_FACTS_V4` is true, append `-p4` to the cache key (after `-v3`). Keep the 6-hour
expiry.

## Verify (done from master after Lovable applies this)

1. Pull the mirror; grep the deployed source for `PROSE_FACTS_V4 = true`, `daylightHours`,
   `windDirSector`, `temp_rain`, `engine_bands`, `Air temperature (not water)` and `-p4`.
2. No auth → 401; wrong token → 401.
3. Signed in, `include_prose: false`, dates nobody has asked for:
   - `weather.engine_bands` holds `daylight_band`, `wind_dir_sector` and `temp_rain`; master
     checks each against the engine's own functions for the same venue and date (latitude from
     `venues_new`, the same Open-Meteo direction).
   - A venue whose water type has one of the 10 effects, on a day its band holds (e.g. water type
     3 with daylight `Long` in summer, or a westerly day on water type 3 or 5): that effect is
     in `weather_effects`.
4. One call with prose (one paid call): the text has no "pressure", no heading, and any water
   temperature it quotes equals `weather.water_temp_c`.

## Rollback

One-line prompt: "In `supabase/functions/get-venue-advice/index.ts` set `PROSE_FACTS_V4` to
`false`; change nothing else." The function then behaves exactly as after 262.
