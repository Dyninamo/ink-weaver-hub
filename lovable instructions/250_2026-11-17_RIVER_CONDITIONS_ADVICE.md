# 250 — `get-river-conditions`: advice that contradicts the river state; stage gauges always "steady"; say why there is no reading

**Date:** 2026-11-17
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** RN diary code review, 2026-11-17 (finding G7). Read from the
deployed-source mirror at `5c2df98` (2026-09-17), which may lag what is
deployed — if the function has changed since, apply the intent, not the line
numbers.

One file: `supabase/functions/get-river-conditions/index.ts`. **Do both tasks.**
Do not change any other function, table, migration or PWA page. No UI change:
the PWA does not call this function; the React Native diary app does, and it
prints `state_label` and `advice` exactly as returned.

## What is wrong (all in the "Inference" section and the handler's use of it)

1. **Advice is keyed on motion alone.** `adviceFor("falling")` always returns
   low-water advice. After a wet week the card reads *"up and coloured,
   continued recession"* and then *"Low, dropping water — fish will be spooky.
   Drop tippet…"*. A river fining down after a flood is the opposite of low
   and clear.
2. **Missing rain data is treated as a dry week.** `stateLabel` does
   `recent ?? 0`, so when Open-Meteo fails the label says "low and clear".
   `project` does `ahead ?? 0`, so a failed forecast reads as "no rain coming".
3. **A stage (level) gauge is always "steady".** `trendOf` divides the 7-day
   change by the reading. Stage is measured from an arbitrary datum — often
   metres above sea level — so a gauge reading 45.30 m needs a 4.5 m change to
   count as a move. Flow (m³/s) is a ratio scale and is fine.
4. **`{ "river_conditions": null }` means two different things**: no gauge
   within 30 km, and "every candidate gauge failed to answer". The app cannot
   tell the angler which.

The height band ("low / normal / up") is still only a proxy from 7-day rain —
the function has no normal range for a gauge. That is not fixed here; the label
is reworded to say "likely" so it is not presented as a measurement.

---

## Task 1 — replace the Inference section

Replace everything from the `// ---------- Inference ----------` comment down
to (not including) `// ---------- Handler ----------` with exactly this:

```ts
// ---------- Inference ----------
// Mirrors FishingDiary/src/lib/riverInference.ts in the fishing-intelligence
// repo; its tests (__tests__/river_inference.test.ts) are the spec of record.
type Trend = "rising" | "falling" | "steady";
// Height/colour band: a PROXY from the last 7 days' rain, not a measurement.
// "unknown" when there is no rainfall figure — a missing figure is not a dry week.
type Band = "low" | "normal" | "high" | "unknown";

// A week's change in stage smaller than this (metres) is "steady".
const LEVEL_MOVE_M = 0.05;

// Flow is a ratio scale: a move is >10% of the current flow, above a small
// floor for sensor jitter. Level is NOT: stage is measured from an arbitrary
// datum (local gauge zero or mAOD), so it gets an absolute threshold.
function trendOf(delta7d: number | null, latest: number | null, kind: "level" | "flow"): Trend {
  if (delta7d === null || latest === null) return "steady";
  if (kind === "level") {
    if (delta7d > LEVEL_MOVE_M) return "rising";
    if (delta7d < -LEVEL_MOVE_M) return "falling";
    return "steady";
  }
  const scale = Math.max(Math.abs(latest), 0.05);
  const rel = delta7d / scale;
  if (delta7d > 0.02 && rel > 0.10) return "rising";
  if (delta7d < -0.02 && rel < -0.10) return "falling";
  return "steady";
}

// With no forecast figure there is nothing to project from: the gauge's own
// trend stands. A missing 7-day figure is likewise not a dry week.
function project(current: Trend, ahead: number | null, recent: number | null): Trend | "spate risk" {
  if (ahead === null) return current;
  if (ahead >= 25) return "spate risk";
  if (ahead >= 10) return "rising";
  if (ahead < 3) {
    if (current === "falling" || (recent !== null && recent < 5)) return "falling";
    return "steady";
  }
  return current;
}

function bandOf(recent: number | null): Band {
  if (recent === null) return "unknown";
  if (recent < 5) return "low";
  if (recent < 20) return "normal";
  return "high";
}

const BAND_TEXT: Record<Band, string> = {
  low: "likely low and clear",
  normal: "likely near normal, carrying some colour",
  high: "likely up and coloured",
  unknown: "height and colour unknown (no rainfall data)",
};

function stateLabel(
  projected: Trend | "spate risk",
  recent: number | null,
  daysSinceRain: number | null,
): string {
  const motion = projected === "spate risk"
    ? "heavy rain forecast — spate likely"
    : projected === "rising"
      ? "rising over the period"
      : projected === "falling"
        ? "continued recession"
        : "holding steady";
  let s = `${BAND_TEXT[bandOf(recent)]}, ${motion}`;
  if (projected === "falling" && daysSinceRain !== null && daysSinceRain >= 5) {
    s += " (no significant rain in 5+ days)";
  }
  return s;
}

// Keyed on the band AND the projected motion together.
function adviceFor(projected: Trend | "spate risk", recent: number | null): string {
  const band = bandOf(recent);
  if (projected === "spate risk") {
    return "Expect rising, coloured water. Fish heavier/weighted nymphs and bright streamers tight to the margins and slacker water; hold off the main flow until it drops and clears. Watch a gauge before travelling.";
  }
  if (projected === "rising") {
    if (band === "low") {
      return "A lift on low water. The first of a rise often switches fish on — fish it as it starts, then go up a hook size and add weight as colour comes in, working the inside of bends and crease lines.";
    }
    if (band === "high") {
      return "Already up and still rising. Fish the margins, slacks and the inside of bends with weighted, bigger/darker patterns, or wait for it to turn; watch a gauge before travelling.";
    }
    return "Water lifting and colouring. Go up a hook size or add weight, fish bigger/darker patterns and the inside of bends and crease lines where fish hold out of the push.";
  }
  if (projected === "falling") {
    if (band === "low") {
      return "Low, clear, dropping water — fish will be spooky. Drop tippet diameter, lengthen leaders, fish smaller dries/nymphs and a careful upstream approach; best at dawn/dusk and in broken/oxygenated water.";
    }
    if (band === "high") {
      return "Up and coloured but dropping — a river fining down, often the best of the fishing. Start with larger/darker patterns and stouter tippet in the edges, tails and slacker water, and scale down as it clears.";
    }
    if (band === "normal") {
      return "Dropping back and clearing from a modest rise — good conditions. Standard tactics, scaling fly size and tippet down as the colour goes.";
    }
    return "Level dropping, but with no rainfall figure the height and colour are a guess — judge it on the bank: if it is thin and clear, go fine and far off; if it is still carrying colour, bigger/darker patterns in the edges.";
  }
  // steady
  if (band === "low") {
    return "Low, clear and holding — fish will be spooky. Drop tippet diameter, lengthen leaders, fish smaller dries/nymphs and a careful upstream approach; best at dawn/dusk and in broken/oxygenated water.";
  }
  if (band === "high") {
    return "Holding up and coloured. Weighted nymphs and bigger/darker patterns in the margins, slacks and inside bends until it starts to drop.";
  }
  if (band === "unknown") {
    return "Level steady. No rainfall figure, so judge the colour on the bank; otherwise standard tactics — match the hatch with dries when fish are looking up, a light nymph through the runs when they are not.";
  }
  return "Settled, near-normal levels. Standard tactics — match the hatch with dries when fish are looking up, otherwise a light nymph through the runs.";
}
```

Then update the four call sites in the handler (step "4. Inference" and the
response object). Nothing else in the handler changes for this task.

```ts
// 4. Inference — driver = flow if present else level
const driver = chosen.flow ?? chosen.level ?? null;
const driverKind: "level" | "flow" = chosen.flow ? "flow" : "level";
const current = driver
  ? trendOf(driver.delta_7d, driver.latest_value, driverKind)
  : "steady";
const projected = project(current, precip.forecast_rain_mm_ahead, precip.recent_rain_mm_7d);
const label = stateLabel(projected, precip.recent_rain_mm_7d, precip.days_since_rain);
const advice = adviceFor(projected, precip.recent_rain_mm_7d);
```

and in the response:

```ts
trend: trendOf(chosen.level.delta_7d, chosen.level.latest_value, "level"),
...
trend: trendOf(chosen.flow.delta_7d, chosen.flow.latest_value, "flow"),
```

**Keep unchanged:** the 7-day comparison (`series.length >= 8 ? series[series.length - 8]`
in both `fetchEASeries` and `fetchNRWSeries` — that is already 7 days back; do
not "fix" it to 7), `fetchPrecip`, the gauge resolution, the
`venue_station_map` upsert, every key of the response object and the three
`trend` / four `projected_trend` values. Only the *text* of `state_label` and
`advice` changes, plus which `trend` a level series gets.

---

## Task 2 — say why `river_conditions` is null

Add one optional field next to `river_conditions` on the two null responses.
Additive only: the 200 status and `river_conditions: null` stay.

1. `fetchEASeries` and `fetchNRWSeries`: add `errored: boolean` to the returned
   object (start `false`). Set it to `true` at every place the function already
   logs a failure — a non-OK HTTP status (`console.warn("EA measures HTTP" …)`,
   `"EA readings HTTP"`, `"NRW HTTP"`) or a caught exception (`"EA measures
   fetch failed"`, `"EA readings fetch failed"`, `"NRW fetch failed"`). Keep the
   existing `console.warn` lines. A gauge that answers with no readings is
   **not** an error.
2. In the candidate loop keep a `let anyErrored = false;` and set
   `anyErrored = anyErrored || series.errored;` after each fetch (both
   branches). When building `chosen`, spread only `level` and `flow`, not
   `errored`.
3. The early return when no mapping exists and `ranked.length === 0`:
   `JSON.stringify({ river_conditions: null, unavailable_reason: "no_gauge" })`.
4. The `if (!chosen)` return:
   `JSON.stringify({ river_conditions: null, unavailable_reason: anyErrored ? "gauge_unreachable" : "no_gauge" })`.

`unavailable_reason` is exactly one of `"no_gauge"` or `"gauge_unreachable"`.

---

## Hard rules (unchanged from 212 — do not weaken)

- `requireUser(req, corsHeaders)` stays the **first** thing the handler does
  after the `OPTIONS` check, before the body is read. Do not add an anon or
  admin path. Do not touch `_shared/user_auth.ts`.
- No new environment variables, no new tables, no new external calls. Keep
  `requireEnv("SUPABASE_URL")` / `requireEnv("SUPABASE_SERVICE_ROLE_KEY")` —
  no fallback values, no `lovableproject.com` / `localhost` defaults.
- Keep `fetchWithTimeout` (15 s) on every outbound request and the
  `MAX_CANDIDATES = 3` / `MAX_DISTANCE_KM = 30` bounds.
- Every caught error keeps its `console.warn` / `console.error`. Do **not**
  introduce `.catch(() => null)` or an empty `catch {}` anywhere.
- On a 500 keep the current behaviour.

## Reply checklist (fill in every line)

- [ ] T1 Inference section replaced verbatim: `LEVEL_MOVE_M`, `bandOf`, `BAND_TEXT`, 3-argument `trendOf`, `project` returns `current` when `ahead === null`, 2-argument `adviceFor`
- [ ] T1 handler: `driverKind` passed to `trendOf`; `"level"` / `"flow"` passed in the response object; `adviceFor(projected, precip.recent_rain_mm_7d)`
- [ ] T2 `errored` returned by `fetchEASeries` and `fetchNRWSeries`; `anyErrored` tracked; `unavailable_reason` on both null responses
- [ ] `requireUser` still first; no other function or file changed
- [ ] The function was **redeployed** (not just committed)

---

## Verify (master side, after the reply — don't trust the apply log)

1. `pipelines\lovable_pull.bat`, then in
   `C:\code\ink-weaver-hub\supabase\functions\get-river-conditions\index.ts`
   grep one marker per change: `LEVEL_MOVE_M`, `bandOf(`, `fining down`,
   `height and colour unknown`, `driverKind`, `unavailable_reason`,
   `gauge_unreachable`. Confirm `requireUser(req, corsHeaders)` still comes
   before `req.json()`, that `series.length - 8` is still there twice, and that
   `grep -n "catch(() => null)"` finds nothing in the file.
2. Auth, against the **deployed** function (Supabase can lag the git push):
   no `Authorization` header → **401**; `Authorization: Bearer garbage` →
   **401**; the anon key as the bearer → **401**.
3. With a real user JWT:
   - body without `lat` → **400** `venue_name, lat, lon required`.
   - `{"venue_name":"probe-250-nowhere","lat":60.5,"lon":-1.2,"date":"<today>"}`
     (Shetland — no EA/NRW gauge within 30 km, so nothing is written to
     `venue_station_map`) → **200** `{"river_conditions":null,"unavailable_reason":"no_gauge"}`.
   - two river venues, for today and for today+7: River Usk
     (`lat 51.898, lon -3.294` — an NRW gauge, `NRW-4041` in master's
     `venue_station_map`) and an EA one such as River Itchen
     (`lat 51.063, lon -1.318`, the venue 212's verification probed). Check on
     each response:
     - `state_label` starts with `likely ` or `height and colour unknown`;
     - if `state_label` contains `up and coloured`, `advice` does **not**
       contain `spooky`;
     - `advice` contains `spooky` only when `recent_rain_mm_7d < 5`;
     - `level.trend` is `rising`/`falling` exactly when `|level.delta_7d| > 0.05`.
   - Probe with real venue names and their real coordinates only. A venue that
     has no `venue_station_map` row yet makes the function **store** one
     (discover-then-store), so a made-up name near a gauge leaves a junk row.
     Which venues are mapped on Supabase was not checked when this was written
     (master has 169 `level_flow` rows; River Itchen is not one of them).
4. In the RN app (needs the build that contains `fetchRiverConditions` in
   `FishingDiary/src/lib/riverConditions.ts`): a river venue shows the new
   wording; a venue with no gauge shows "No working river gauge found near
   this water."; airplane mode shows "River levels could not be fetched".

## Context

- Reference implementation and tests (already changed to match the code above):
  `FishingDiary/src/lib/riverInference.ts`,
  `FishingDiary/__tests__/river_inference.test.ts`. The app does not run that
  code for the card — it prints what this function returns — so this prompt is
  what changes the text the angler reads.
- App side of Task 2: `FishingDiary/src/lib/riverConditions.ts`
  (`fetchRiverConditions` reads `unavailable_reason`; until this is deployed
  both cases read as "no gauge").
- Original function spec: `212_2026-06-03_GET_RIVER_CONDITIONS_EDGE_FN.md`
  (its §4 thresholds are superseded by Task 1 here).
- Known and **not** addressed here: the height band is a rain proxy (needs a
  per-station normal range); `project` ignores an observed rise when little rain
  is forecast (a rising gauge with a dry week locally still projects
  "falling"); the Python original `scripts/tactical/_river_advice_engine.py`
  `summarise_readings` compares 6 days back, not 7.
