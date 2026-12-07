# 261 — `get-venue-advice`: match advice by condition, with the card's bands and three new conditions

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** on 2026-12-07 three tables were republished from master: `wt_condition_advice` (127
sourced weather rules: `config/weather_rules.yaml`), `pattern_weather_effects` (43 rows, engine
v2.0) and `pattern_fly_conditions` (272 rows). Read from the mirror at `7a6ef63`, the function
cannot use them properly:

1. It matches rows on `condition_value` alone, so a value is checked against every condition.
2. Its temperature and rain bands (4/10/16/22 °C; 2/8 mm) differ from the bands the rules and the
   engine were built on (6/12/16 °C; 0.5/5/15 mm). A 7 °C day is "cool" to the app but "cold" to
   the rules.
3. The rules add three conditions the app never computes: `water_temp` (estimated from the past
   days' air), `light` (cloud cover) and `river_state` (rain over the past days; rivers only).
4. 24 of the 43 engine effects, and 158 of the 272 fly conditions, apply to **every** water type
   and are stored with `water_type_id` NULL. The function reads only `.eq('water_type_id', …)`, so
   it never sees them: Grafham Water now gets no weather effects at all.

One file: `supabase/functions/get-venue-advice/index.ts`. Do not change any other function,
table, migration or PWA page, the prose model or prompt, the 259 wind code, the 260 cache rules,
or the response fields that exist today (only add fields).

## Rollback switch

Put this at the top of the file, under the imports:

```ts
// 261: match advice by condition type with the master's bands. false = the pre-261 behaviour,
// exactly (the old queries, filters and cache keys). Flip this to roll 261 back.
const MATCH_V2 = true
```

**Everything below runs only when `MATCH_V2` is true.** Keep every existing line that it replaces,
and choose between old and new with `MATCH_V2`, so that setting it to `false` gives back today's
function unchanged. Do not delete `classifyTemp`, `classifyPrecip`, `classifyPressure` or the
existing filter code.

## Task 1 — the master's bands (add these functions next to the existing classifiers)

They copy `scripts/tactical/advice_card.py` and `analysis/pattern_discovery.py` on master. Every
band is `low <= value < high`.

```ts
// 261: bands as on master (advice_card.py / pattern_discovery.py). Keep them equal.
function ruleTemp(t: number) {          // daily mean air, °C
  if (t < 6) return 'cold'
  if (t < 12) return 'cool'
  if (t < 16) return 'mild'
  return 'warm'
}
function ruleRain(mm: number) {         // the day's total, mm
  if (mm < 0.5) return 'dry'
  if (mm < 5) return 'light rain'
  if (mm < 15) return 'moderate rain'
  return 'heavy rain'
}
function ruleWaterTemp(c: number | null) {   // gaps between bands carry no rule
  if (c == null) return null
  if (c < 4) return 'cold water'
  if (c >= 10 && c < 16) return 'optimal water'
  if (c >= 19) return 'hot water'
  return null
}
function ruleLight(cloudPct: number | null) {
  if (cloudPct == null) return null
  if (cloudPct < 25) return 'bright'
  if (cloudPct >= 75) return 'overcast'
  return null
}
// Water temperature: weighted mean of the last 5 days' air (up to today) and the target day,
// clipped per water type. [past weight, min °C, max °C]; master's _river_advice_engine.py.
const WATER_TEMP_MODEL: Record<number, [number, number, number]> = {
  1: [0.55, 4, 22], 2: [0.70, 5, 22], 3: [0.50, 3, 20], 4: [0.60, 7, 16],
  5: [0.45, 3, 22], 6: [0.55, 5, 17], 7: [0.65, 4, 18],
}
const RIVER_TYPES = new Set([3, 4, 5, 6])
function riverState(precip: number[], month: number) {
  // precip: the 7 days before the target, oldest first, then the target day (8 values).
  const today = precip[7] ?? 0
  const hist = precip.slice(0, 7)
  const recent = today + (hist[6] ?? 0)
  const before = (hist[4] ?? 0) + (hist[5] ?? 0)
  if (recent >= 15) return 'river high'
  if (before >= 10 && recent < 3) return 'river falling'
  const week = hist.reduce((a, b) => a + b, 0) + today
  if (week < 5 && month >= 6 && month <= 9) return 'river low'
  return null
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
```

## Task 2 — fetch the past week and cloud cover

In `fetchWeather`, when `MATCH_V2` is true:

- request `start_date` = the target date minus 7 days (`end_date` stays the target date), and add
  `cloud_cover_mean` to the `daily=` list;
- the target day is now the **last** entry of each daily array, not `[0]`: use it for every field
  the function already returns (temperatures, wind, pressure, rain, sunrise, sunset), so those
  values are unchanged;
- add these fields to the returned object (keep every existing field and `bands` as they are):

```ts
    // 261
    const n = d.time.length - 1
    const londonToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
    const airMeans = d.time.map((t: string, i: number) => ({ t, v: (d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2 }))
      .filter((x: { t: string, v: number }) => Number.isFinite(x.v))
    const past = airMeans.filter((x: { t: string }) => x.t <= londonToday).slice(-5)
    const pastMean = past.length ? past.reduce((a: number, x: { v: number }) => a + x.v, 0) / past.length : null
    const targetMean = avgTemp
    const cloudPct = d.cloud_cover_mean?.[n] ?? null
    const precipSeries = d.precipitation_sum.map((x: number | null) => x ?? 0)
```

and return, beside `bands`:

```ts
      cloud_cover_pct: cloudPct,
      past_air_mean_c: pastMean == null ? null : Math.round(pastMean * 10) / 10,
      precip_series: precipSeries,
      target_air_mean_c: targetMean,
```

`fetchWeather` needs the venue's `water_type_id` for nothing here; the water temperature is worked
out in Task 3, where the water type is known.

## Task 3 — rule bands for the day

After `const weather = weatherResult`, when `MATCH_V2` and `weather` are both set:

```ts
    // 261: the day's band for each condition the rules and the engine use.
    let ruleBands: Record<string, string | null> | null = null
    let waterTempC: number | null = null
    if (MATCH_V2 && weather) {
      const [w, lo, hi] = WATER_TEMP_MODEL[waterTypeId] ?? [0.45, 0, 25]
      if (weather.past_air_mean_c != null) {
        const est = weather.past_air_mean_c * w + weather.target_air_mean_c * (1 - w)
        waterTempC = Math.round(Math.max(lo, Math.min(est, hi)) * 10) / 10
      }
      ruleBands = {
        temperature: ruleTemp(weather.temp_avg_c),
        wind: weather.wind_mean_ms == null ? null : classifyWind(weather.wind_mean_ms),
        rainfall: ruleRain(weather.precip_mm),
        water_temp: ruleWaterTemp(waterTempC),
        light: ruleLight(weather.cloud_cover_pct),
        river_state: RIVER_TYPES.has(waterTypeId) ? riverState(weather.precip_series, month) : null,
      }
    }
```

## Task 4 — read the all-water-type rows

When `MATCH_V2` is true, change two of the parallel queries (the others stay as they are):

```ts
      // weather effects: this water type's and every-water-type rows, this month's or all-year
      sb.from('pattern_weather_effects').select('*')
        .or(`water_type_id.eq.${waterTypeId},water_type_id.is.null`)
        .or(`month.eq.${month},month.is.null`)
        .order('confidence', { ascending: false }).limit(200),
      // fly conditions: the same
      sb.from('pattern_fly_conditions').select('*')
        .or(`water_type_id.eq.${waterTypeId},water_type_id.is.null`)
        .or(`month.eq.${month},month.is.null`)
        .order('confidence', { ascending: false }).limit(200),
```

`waterTypeId` and `month` are numbers from the venue row and the date, not user text. Both tables
hold under 300 rows in all, so 200 is a bound, not a page.

## Task 5 — match by condition type

When `MATCH_V2` and `ruleBands` are set, replace the three value-only filters with these.

```ts
    // 261: engine rows carry the variable name and capitalised bands (pattern_discovery.py).
    const engineBands: Record<string, string | null> = {
      temp_band: cap(ruleBands.temperature!),
      wind_band: ruleBands.wind ? cap(ruleBands.wind) : null,
      rain_band: cap(ruleBands.rainfall!.replace(' rain', '')),
      temp_wind: ruleBands.wind ? `${cap(ruleBands.temperature!)}+${cap(ruleBands.wind)}` : null,
      season: ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer',
               'Autumn', 'Autumn', 'Autumn', 'Winter'][month - 1],
      day_type: [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()) ? 'Weekend' : 'Weekday',
    }
    const engineMatch = (variable: string, value: string | null) =>
      value != null && engineBands[variable] != null &&
      engineBands[variable]!.toLowerCase() === value.toLowerCase()
    // A venue's own water type first, then the all-water rows, each by confidence.
    const ownFirst = (a: { water_type_id: number | null }, b: { water_type_id: number | null }) =>
      (a.water_type_id == null ? 1 : 0) - (b.water_type_id == null ? 1 : 0)
```

- **Tier 2 fly conditions:** keep a fly when `engineMatch(f.condition_type, f.condition_value)`;
  sort the matches with `ownFirst` (stable, so confidence order holds within each group).
- **Weather effects:** keep an effect when `engineMatch(e.variable, e.condition_value)` and
  `e.is_interaction` is not true unless `e.variable === 'temp_wind'`; sort with `ownFirst`.
- **Condition advice:** keep a rule when
  `ruleBands[a.condition_type] != null && ruleBands[a.condition_type] === a.condition_value?.toLowerCase()`.
  Then sort by how far it moves the odds, so the four returned are the ones that matter, with
  hot water always first:

```ts
      relevantCondAdvice.sort((a, b) =>
        (b.condition_value === 'hot water' ? 1 : 0) - (a.condition_value === 'hot water' ? 1 : 0) ||
        Math.abs((b.catch_modifier ?? 1) - 1) - Math.abs((a.catch_modifier ?? 1) - 1))
```

The `slice(0, 6)` / `slice(0, 4)` / `slice(0, 12)` limits in the response stay as they are.

## Task 6 — say which bands were used (additive)

When `MATCH_V2` is true, add to the response's `weather` object (it is not there when false):

```ts
      rule_bands: ruleBands,
      water_temp_c: waterTempC,
      cloud_cover_pct: weather.cloud_cover_pct,
```

## Task 7 — cache key

When `MATCH_V2` is true, append `-m2` to the existing `cacheKey` (after the 260 `prose`/`data`
part), so a response built by the old matching is never served by the new and the switch flips
cleanly both ways. Old keys expire by themselves within 6 hours.

## Verify (done from master after Lovable applies this)

1. Pull the mirror; grep the deployed source for `MATCH_V2 = true`, `ruleWaterTemp`, `riverState`,
   `water_type_id.is.null` and `-m2`.
2. No auth → 401 (unchanged).
3. Signed-in (test account), `include_prose: false`, a date nobody has asked for:
   - **AW-GRAFHAM** (large reservoir): `weather.rule_bands` present with `river_state: null`;
     `weather_effects` non-empty (all-water rows); `condition_advice` rows each match a
     `rule_bands` entry by type and value.
   - **A river venue**: `rule_bands.river_state` set or null as master's card says for the same
     date (`python scripts/tactical/advice_card.py "<venue>" <date>`), and `water_temp_c` within
     0.5 °C of the card's estimate.
4. The bands agree with the card for both venues: temperature, wind, rainfall, light.

## Rollback

One-line prompt: "In `supabase/functions/get-venue-advice/index.ts` set `MATCH_V2` to `false`;
change nothing else." The function then behaves exactly as before 261. The data side has its own
rollback point (`data/_rollback/2026-12-07_weather_rules_and_engine_v2`, restored with
`Database/sync/rollback_point.py`); either can be rolled back without the other.
