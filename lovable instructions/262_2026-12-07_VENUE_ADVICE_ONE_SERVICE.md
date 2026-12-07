# 262 — `get-venue-advice` becomes the one advice service (phone and PWA)

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** there are three advice engines today. The PWA shows `get-ai-advice-v2`; the RN diary
app runs its own engine on the phone from a bundled file; and `get-venue-advice`, the only one
that reads the sourced weather rules (`wt_condition_advice`, prompts 259–261), has no caller. The
decision (Nick, 2026-12-07) is to make `get-venue-advice` the single service both apps call, and
have each app only lay out what it returns. The phone keeps a copy of each answer for use on the
water without signal.

To get there, this function must return everything the phone shows today. It lacks five sections:
the read of the day, the tactical plan, the venue's own flies for the month, top spots and venue
tips. It also lacks live river readings. And its prose comes from Gemini through the Lovable
gateway, a second paid AI with no quota; the rest of the app uses Claude with the 247 quota.

**Scope:** one migration, one new shared file (`supabase/functions/_shared/advice_templates.ts`)
and `supabase/functions/get-venue-advice/index.ts`. Do not change any other function, table or
PWA page. Do not remove or rename any response field that exists today: only add fields. Keep
`requireUser`, the 259 wind code, the 260 cache rules and everything 261 added.

## Rollback switch

Under the existing `MATCH_V2` constant, add:

```ts
// 262: the single advice service: venue sections, tactical plan, river readings, Claude prose.
// false = the 261 behaviour, exactly (same queries, response, prose model and cache keys).
const ADVICE_V3 = true
```

**Everything below runs only when `ADVICE_V3` is true.** Keep the code it replaces and choose
with `ADVICE_V3`, so that `false` gives back today's function unchanged.

## Task 1 — migration

```sql
-- 262: the venue's advice sections, projected on master from its slice
-- (scripts/tactical/build_venue_advice_bundle.py build_entry: keys v, f, sp, t, m, n).
alter table public.venue_slices add column if not exists advice jsonb;

-- 262: tactical-plan templates, published from master (config/tactical_plans.json).
create table if not exists public.advice_tactical_plans (
  water_kind  text    not null,   -- stillwater_large | stillwater_small | stillwater_wild | river_spate | river_chalk
  season      text    not null,   -- winter | early_spring | late_spring | summer | autumn
  slot        integer not null,   -- 0-based order within the plan
  label       text    not null,
  rig         text    not null,
  flies       text    not null,
  where_text  text    not null,
  why         text    not null,
  primary key (water_kind, season, slot)
);
alter table public.advice_tactical_plans enable row level security;
-- No policies: only the service role (this function, publish-table) reads or writes it.
```

## Task 2 — `supabase/functions/_shared/advice_templates.ts` (new file)

This is the RN app's `FishingDiary/src/lib/adviceTemplates.ts` moved to the server, so both apps
get one implementation. Two changes from the phone copy: the plan rows come from the table rather
than a bundled JSON file, and **the read of the day no longer mentions air pressure**. The sourced
research behind `config/weather_rules.yaml` found no evidence that pressure affects trout, and
the rules hold none on purpose. Create the file exactly as below.

```ts
// 262: advice text and tactical plan, shared by get-venue-advice. Moved from the RN app
// (FishingDiary/src/lib/adviceTemplates.ts) so both apps read one implementation.

export interface DailyForecast {
  temp_max_c?: number | null
  temp_avg_c?: number | null
  wind_max_mph?: number | null
  wind_direction?: number | null
  cloud_pct?: number | null
  precip_mm?: number | null
}
export interface TacticalPlanRow { label: string; rig: string; flies: string; where: string; why: string }
export interface PlanTableRow { slot: number; label: string; rig: string; flies: string; where_text: string; why: string }
export type FlyEntry = { n: string; s: number; o: number; r: string; su: string; hm: number[]; cm: number }

const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW']
export function windCardinal(deg: number | null | undefined): string {
  if (deg == null) return '?'
  return COMPASS[Math.round(deg / 22.5) % 16]
}

export function seasonBucket(month: number): string {
  if ([12, 1, 2].includes(month)) return 'winter'
  if ([3, 4].includes(month)) return 'early_spring'
  if (month === 5) return 'late_spring'
  if ([6, 7, 8].includes(month)) return 'summer'
  return 'autumn'
}

export const WATER_KIND_MAP: Record<string, string> = {
  large_reservoir: 'stillwater_large', medium_fishery: 'stillwater_small',
  small_commercial: 'stillwater_small', hill_loch: 'stillwater_wild', lough: 'stillwater_wild',
  spate: 'river_spate', freestone: 'river_spate', salmon_river: 'river_spate',
  chalk_stream: 'river_chalk', limestone: 'river_chalk', spring_fed: 'river_chalk',
  mixed: 'stillwater_small',
}
const ARCHETYPE_FOR_WT_ID: Record<number, string> = {
  1: 'medium_fishery', 2: 'large_reservoir', 3: 'freestone', 4: 'chalk_stream',
  5: 'spate', 6: 'limestone', 7: 'hill_loch',
}
const RIVER_ARCHETYPES = new Set(['spate', 'freestone', 'salmon_river', 'chalk_stream', 'limestone', 'spring_fed'])
const RIVER_WT_IDS = new Set([3, 4, 5, 6])

/** The slice's archetype, unless it is empty or contradicts the venue's water type. */
export function resolveArchetype(bundled: string | undefined | null, wt: number | undefined | null): string {
  const fallback = (wt != null ? ARCHETYPE_FOR_WT_ID[wt] : undefined) ?? 'medium_fishery'
  const a = (bundled ?? '').trim().toLowerCase()
  if (!a || !(a in WATER_KIND_MAP)) return fallback
  if (wt != null && ARCHETYPE_FOR_WT_ID[wt] && RIVER_ARCHETYPES.has(a) !== RIVER_WT_IDS.has(wt)) return fallback
  return a
}
export function waterKindFor(archetype: string): string {
  return WATER_KIND_MAP[archetype.toLowerCase()] ?? 'stillwater_small'
}

/** Read of the day. Every sentence rests on a figure in `daily`; a missing figure says nothing. */
export function buildReadText(daily: DailyForecast, month: number): string {
  const tmax = daily.temp_max_c, tmean = daily.temp_avg_c, wind = daily.wind_max_mph
  const windDir = daily.wind_direction, cloud = daily.cloud_pct, precip = daily.precip_mm ?? 0
  const f1 = (x: number | null | undefined) => x == null ? '?' : x.toFixed(1)
  const parts: string[] = []
  if ([12, 1, 2].includes(month)) {
    parts.push('Cold-water conditions. Grayling focus on rivers, slow-retrieve tactics on stillwaters.')
  } else if ([3, 4].includes(month)) {
    parts.push(tmean != null && tmean > 11
      ? `Mild for early spring${tmax != null ? ` at ${tmax.toFixed(1)}°C` : ''} — fish metabolism is waking up after the early-spring cold.`
      : `Early spring, mean ${f1(tmean)}°C — fish still lethargic. Focus on the warmer afternoon window.`)
  } else if ([5, 6].includes(month)) {
    parts.push(`Peak dry-fly conditions, ${f1(tmax)}°C afternoon high.`)
  } else if ([7, 8].includes(month)) {
    parts.push(`High-summer temperatures (${f1(tmax)}°C). Scale down, fish early and late.`)
  } else {
    parts.push(`Autumn conditions, ${f1(tmean)}°C mean. Pre-spawning aggression.`)
  }
  if (cloud != null && cloud > 75) parts.push('Heavy cloud cover will keep fish active throughout the day — classic buzzer / subsurface conditions.')
  else if (cloud != null && cloud > 40) parts.push('Mixed cloud — adaptable conditions, watch the sky.')
  else if (cloud != null) parts.push('Bright conditions — fish deeper, use smaller flies, stalk shaded areas.')
  if (wind != null) {
    const from = windDir != null ? ` from the ${windCardinal(windDir)}` : ''
    if (wind > 15) parts.push(`Strong wind up to ${Math.round(wind)} mph${from} — drifts will be fast, boat control difficult; bank anglers should fish the downwind shore where food concentrates.`)
    else if (wind > 10) parts.push(`Moderate wind up to ${Math.round(wind)} mph${from} — good for wind-lane tactics; fish the downwind end of drifts.`)
    else parts.push(`Light wind (${Math.round(wind)} mph${from}) — delicate presentation matters, fish can see you easily.`)
  }
  if (precip > 5) parts.push(`Significant rain expected (${precip.toFixed(1)} mm) — water will rise and colour; weighted patterns become key.`)
  else if (precip > 0.5) parts.push(`Light rain (${precip.toFixed(1)} mm) — little effect.`)
  return parts.join(' ')
}

/** Tactical plan: the template rows with {cardinal} / {wind_max} / {cloud} filled from the forecast. */
export function buildTacticalPlan(daily: DailyForecast, rows: PlanTableRow[]): TacticalPlanRow[] {
  const cardinal = windCardinal(daily.wind_direction)
  const subs: Record<string, string> = {
    cardinal: cardinal === '?' ? 'prevailing' : cardinal,
    wind_max: daily.wind_max_mph != null ? Math.round(daily.wind_max_mph).toString() : '?',
    cloud: daily.cloud_pct != null ? Math.round(daily.cloud_pct).toString() : '?',
  }
  const sub = (s: string) => s.replace(/\{(cardinal|wind_max|cloud)\}/g, (_, k: string) => subs[k])
  return [...rows].sort((a, b) => a.slot - b.slot)
    .filter((r) => r.label !== 'n/a')
    .map((r) => ({ label: sub(r.label), rig: sub(r.rig), flies: sub(r.flies), where: sub(r.where_text), why: sub(r.why) }))
}

/** The venue's flies for the month: hatch-month flies and strong all-season flies first, topped up. */
export function filterFliesForMonth(flies: FlyEntry[], month: number, maxOut = 12): FlyEntry[] {
  const offType = (f: FlyEntry) => f.r === 'OFF-TYPE' || f.su === 'occasional'
  const out: FlyEntry[] = []
  for (const f of flies) {
    if (offType(f)) continue
    if ((f.hm || []).includes(month)) { out.push(f); continue }
    if (['CANONICAL', 'STRONG', 'MEDIUM'].includes(f.r) && (f.cm || 0) >= 3) out.push(f)
  }
  const seen = new Set(out.map((f) => f.n))
  for (const f of flies) {
    if (out.length >= maxOut) break
    if (!seen.has(f.n) && !offType(f)) out.push(f)
  }
  return out.slice(0, maxOut)
}
```

## Task 3 — read the new data

In `get-venue-advice/index.ts`, import from `../_shared/advice_templates.ts` and
`../_shared/ai_quota.ts` (`consumeAiQuota`, `AI_QUOTA_EXCEEDED_MESSAGE`) and
`../_shared/anthropic.ts` (`callAnthropic`).

When `ADVICE_V3` is true, after the venue is resolved, fetch alongside the existing parallel
queries (add them to the same `Promise.all`):

```ts
      // 262: the venue's advice sections (projected on master from its slice)
      sb.from('venue_slices').select('advice, slice_built_at').eq('venue_id', venue.venue_id).maybeSingle(),
```

Then, once the archetype is known (below), read the plan rows for its water kind and season,
falling back to the small-stillwater plan for that season when there are none:

```ts
    // 262
    const advice = ADVICE_V3 ? (sliceResult?.data?.advice ?? null) : null
    const archetype = resolveArchetype(advice?.v?.a, waterTypeId)
    const season = seasonBucket(month)
    let { data: planRows } = await sb.from('advice_tactical_plans')
      .select('slot, label, rig, flies, where_text, why')
      .eq('water_kind', waterKindFor(archetype)).eq('season', season).limit(10)
    if (!planRows?.length) {
      ({ data: planRows } = await sb.from('advice_tactical_plans')
        .select('slot, label, rig, flies, where_text, why')
        .eq('water_kind', 'stillwater_small').eq('season', season).limit(10))
    }
```

## Task 4 — live river readings (river venues only)

For water types 3, 4, 5 and 6, call the existing `get-river-conditions` function from inside
this one. Do not copy its code: it stays the only implementation. Run the call in the same
`Promise.all` and forward the caller's own `Authorization` header, so it passes that function's
`requireUser`:

```ts
      // 262: river readings from get-river-conditions itself (one implementation, not a copy)
      (ADVICE_V3 && RIVER_TYPES.has(waterTypeId) && venue.latitude && venue.longitude)
        ? fetch(`${requireEnv('SUPABASE_URL')}/functions/v1/get-river-conditions`, {
            method: 'POST',
            headers: {
              'Authorization': req.headers.get('Authorization') ?? '',
              'apikey': requireEnv('SUPABASE_ANON_KEY'),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ venue_name: venue.name, lat: venue.latitude, lon: venue.longitude, date }),
            signal: AbortSignal.timeout(20000),
          }).then((r) => r.ok ? r.json() : null).catch((e) => { console.error('river fetch failed', e); return { failed: true } })
        : Promise.resolve(null),
```

Add both new entries at the **end** of the `Promise.all` list and the destructuring, as
`sliceResult` and `riverResult`, so no existing position moves. Then:

```ts
    // 262
    const riverConditions = riverResult?.river_conditions ?? null
    const riverNote = !ADVICE_V3 || !RIVER_TYPES.has(waterTypeId) ? null
      : riverConditions ? null
      : riverResult?.unavailable_reason === 'no_gauge' ? 'No river gauge near this venue.'
      : 'River readings unavailable right now.'
```

Logging the failure (`console.error`, as above) is required; do not swallow it. The 261
`riverState` band from rainfall is unchanged and still drives the rules.

## Task 5 — build the sections

In `fetchWeather`, when `ADVICE_V3` is true, add `wind_direction_10m_dominant` to the `daily=`
list and return `wind_direction_deg: d.wind_direction_10m_dominant?.[i] ?? null` beside the
existing fields (the target day's entry, as 261 does for the others).

When `ADVICE_V3` is true, after the 261 rule bands:

```ts
    // 262: the forecast in the units the templates use. Wind is stored in m/s (259);
    // mph is worked out here, once, with the existing MPH_PER_MS.
    const daily = weather ? {
      temp_max_c: weather.temp_max_c, temp_avg_c: weather.temp_avg_c,
      wind_max_mph: weather.wind_max_ms == null ? null : weather.wind_max_ms * MPH_PER_MS,
      wind_direction: weather.wind_direction_deg ?? null,
      cloud_pct: weather.cloud_cover_pct ?? null, precip_mm: weather.precip_mm,
    } : null
    const monthData = advice?.m?.[String(month).padStart(2, '0')] ?? null
```

and add to the response object (beside the existing fields, which stay as they are):

```ts
      schema_version: 3,
      generated_at: new Date().toISOString(),
      valid_for_date: date,
      archetype,
      forecast_available: weather != null,
      forecast_note: weather ? null
        : 'No live forecast for this date (more than about 14 days ahead, or the weather service failed). Showing typical guidance for the month.',
      read_text: daily ? buildReadText(daily, month) : null,
      tactical_plan: buildTacticalPlan(daily ?? {}, planRows ?? []),
      venue_flies: advice?.f ? filterFliesForMonth(advice.f, month, 12) : [],
      monthly_hatches: (monthData?.h ?? []).map((h: Record<string, string>) => ({
        species: h.sp, family: h.fa || null, time_of_day: h.tod || null, notes: h.no || null })),
      monthly_narrative: monthData?.wn || null,
      top_spots: (advice?.sp ?? []).map(([name, mentions]: [string, number]) => ({ name, mentions })),
      venue_tips: (advice?.t ?? []).map(([title, content]: [string, string]) => ({ title, content })),
      n_reports: advice?.n ?? null,
      slice_built_at: sliceResult?.data?.slice_built_at ?? null,
      river_conditions: riverConditions,
      river_note: riverNote,
      prose_note: null as string | null,
```

`venue_flies` is a new field. The existing `fly_recommendations` and `hatches` stay exactly as
they are. A venue with no `advice` row still answers: its venue sections are empty lists or null
and every other field is filled as today.

## Task 6 — prose from Claude, under the 247 quota

When `ADVICE_V3` is true, replace the Lovable-gateway Gemini call with Claude (keep the old
call for `ADVICE_V3 = false`):

- Consume quota **immediately before** the paid call, never at the top, so a cache hit or a
  `include_prose: false` request costs nothing:
  `await consumeAiQuota(sb, auth.user.id, 'get-venue-advice', 20)`.
- Quota refused → do **not** fail the request. Return the structured advice with `prose: null`
  and `prose_note: AI_QUOTA_EXCEEDED_MESSAGE`. Do not cache that response (as with a failed
  prose call today).
- Call: `callAnthropic({ systemPrompt: <the existing system sentence>, messages: [{ role: 'user', content: buildProsePrompt(structured) }], maxTokens: 500, temperature: 0.4 })`
  and use `result.text`. On error: `console.error`, `prose: null`,
  `prose_note: 'Advice text unavailable right now.'`, no cache.
- In `buildProsePrompt`, add the read of the day, the first two tactical-plan rows and the first
  six `venue_flies` names to the data it already passes, and tell the model to use only the flies
  named in the data.

## Task 7a — fix: a day with no temperatures counted as 0 °C (261)

In `fetchWeather`, 261's `airMeans` computes `(max + min) / 2` for every day. When Open-Meteo has
neither value for a day, that is `(null + null) / 2 = 0`, which passes `Number.isFinite`, so the
day enters the water-temperature estimate as 0 °C. When `ADVICE_V3` is true, keep a day only when
both values are numbers:

```ts
    // 262: skip a day unless both temperatures are numbers (null + null = 0 passed the old filter)
    const airMeans = d.time
      .map((t: string, i: number) => ({ t, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i] }))
      .filter((x: { hi: unknown, lo: unknown }) => typeof x.hi === 'number' && typeof x.lo === 'number')
      .map((x: { t: string, hi: number, lo: number }) => ({ t: x.t, v: (x.hi + x.lo) / 2 }))
```

With `ADVICE_V3` false, the 261 line stays as it is.

## Task 7 — cache key

When `ADVICE_V3` is true, append `-v3` to the cache key (after `-m2`). Keep the 6-hour expiry.

## Verify (done from master after Lovable applies this, and after master pushes the data)

Before verifying, master runs `Database/sync/push_venue_slices.py` (fills `venue_slices.advice`)
and publishes `advice_tactical_plans` with `Database/sync/publish_table.py`.

1. Pull the mirror; grep the deployed source for `ADVICE_V3 = true`, `_shared/advice_templates.ts`,
   `get-river-conditions`, `consumeAiQuota(`, `'get-venue-advice'` and `-v3`. Confirm that
   `ai.gateway.lovable.dev` is only reached when `ADVICE_V3` is false.
2. No auth → 401. Wrong token → 401.
3. Signed in (test account), `include_prose: false`:
   - **AW-GRAFHAM**, tomorrow: `schema_version: 3`; `read_text` has no "pressure"; `tactical_plan`
     has 3–4 rows; `venue_flies`, `top_spots`, `venue_tips` non-empty; `river_conditions` null.
   - **A river venue with an EA gauge**, tomorrow: `river_conditions` equals what
     `get-river-conditions` returns for the same venue and date.
   - **AW-GRAFHAM, 30 days ahead:** `forecast_available: false`, `forecast_note` set,
     `tactical_plan` still present.
4. With prose, once: `prose` written by Claude; the second identical call is a cache hit and does
   not consume quota.

## Rollback

One-line prompt: "In `supabase/functions/get-venue-advice/index.ts` set `ADVICE_V3` to `false`;
change nothing else." The function then behaves exactly as after 261. The new column, table and
shared file are unused while it is false.
