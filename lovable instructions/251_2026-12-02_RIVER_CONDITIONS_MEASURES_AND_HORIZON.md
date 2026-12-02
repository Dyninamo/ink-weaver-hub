# 251 — `get-river-conditions`: read the gauge series that has recent data; a reading for today is not a projection

**Date:** 2026-12-02
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** live verification of 250 on 2026-12-02 (signed-in probes as a test user).
Read from the mirror at `5728acf`, which is what 250 deployed.

One file: `supabase/functions/get-river-conditions/index.ts`. **Do all three tasks.**
Do not change any other function, table, migration or PWA page. No UI change: the
React Native diary app prints `state_label` and `advice` exactly as returned.

## What is wrong

1. **The function picks a gauge series that has no recent readings.** `pick()` prefers
   the daily-mean measure (`-m-86400-`), then any `period === 86400` measure. On EA
   stations those daily series are "qualified" data, published weeks late, so for the
   last 14 days they hold **0 readings**. The 15-minute instantaneous series (`-i-900-`)
   is current. Measured 2026-12-02 for the River Itchen's two nearest gauges:

   | Measure | Readings in the last 14 days |
   |---|---|
   | Abbey Mill `level-max-86400` (what `pick` chose) | 0 |
   | Abbey Mill `level-i-900` | 807 |
   | Easton `flow-m-86400` (what `pick` chose) | 0 |
   | Easton `level-i-900` | 1,299 |

   So the Itchen, and probably most EA rivers, get `river_conditions: null`, although
   the gauges are working. The readings are already averaged to one value per day
   before `delta_7d` is taken, so a 15-minute series gives the same daily series shape.

2. **Asking about today, the gauge trend is thrown away.** `fetchPrecip` counts
   `forecast_rain_mm_ahead` only for days **after** today, so for today's date it is
   always 0. `project()` then treats that 0 as "dry ahead": a river that rose 0.70 m
   this week (River Usk, 2026-12-02) reads **"likely up and coloured, holding
   steady"**. Today has no period ahead, so the gauge's own trend is the answer.

3. **A rise with nothing more forecast is projected "steady".** For a future date with a
   dry forecast, a river that has risen will be dropping back by then. It should
   project recession, as a falling river already does.

---

## Task 1 — try the measures freshest first, and move on when one is empty

In `fetchEASeries`, replace everything from `const pick = (param` down to the
function's final `return out;` (the `pick` helper **and** the readings loop) with
this. The fetch, the daily bucketing, `series.length - 8`, the summary object and
every `console.warn` are the same as now; what changes is that each parameter tries
up to three measures, freshest first, and stops at the first that has readings.

```ts
  // Measures for one parameter, freshest first (prompt 251). EA's daily series
  // are "qualified" data published weeks late, so for the last 14 days they are
  // usually empty; the 15-minute instantaneous series is current. Daily max/min
  // are not a level or flow to trend on, so they are never used.
  const ordered = (param: "level" | "flow"): EAMeasure[] => {
    const candidates = measures.filter((m) => {
      if ((m.parameter ?? "").toLowerCase() !== param) return false;
      const id = (m["@id"] ?? "").toLowerCase();
      if (param === "level" && /gw|dipped|borehole|tidal/.test(id)) return false;
      if (/-(max|min)-86400-/.test(id)) return false;
      return true;
    });
    const rank = (m: EAMeasure): number => {
      const id = (m["@id"] ?? "").toLowerCase();
      if (id.includes("-i-900-") || m.period === 900) return 0;
      if (id.includes("-m-86400-")) return 1;
      if (m.period === 86400) return 2;
      return 3;
    };
    return [...candidates].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_MEASURES_PER_PARAM);
  };

  const minDate = daysAgo(14);
  for (const param of ["level", "flow"] as const) {
    for (const m of ordered(param)) {
      try {
        const url = `${m["@id"]}/readings.json?_limit=2000&min-date=${minDate}`;
        const r = await fetchWithTimeout(url);
        if (!r.ok) {
          console.warn("EA readings HTTP", r.status, m["@id"]);
          out.errored = true;
          continue; // next measure for this parameter
        }
        const j = await r.json();
        const items: { dateTime: string; value: number }[] = (j.items ?? [])
          .filter((it: { value: unknown }) => typeof it.value === "number");
        // bucket to daily mean
        const byDay = new Map<string, { sum: number; n: number }>();
        for (const it of items) {
          const day = it.dateTime.slice(0, 10);
          const cur = byDay.get(day) ?? { sum: 0, n: 0 };
          cur.sum += it.value;
          cur.n += 1;
          byDay.set(day, cur);
        }
        const series = [...byDay.entries()]
          .map(([d, v]) => ({ d, v: v.sum / v.n }))
          .sort((a, b) => (a.d < b.d ? -1 : 1));
        if (series.length === 0) continue; // empty is not an error: next measure
        const latest = series[series.length - 1];
        const sevenBack = series.length >= 8 ? series[series.length - 8].v : null;
        out[param] = {
          latest_value: latest.v,
          latest_date: latest.d,
          delta_7d: sevenBack !== null ? latest.v - sevenBack : null,
          n_days: series.length,
          unit: m.unitName ?? (param === "level" ? "m" : "m³/s"),
        };
        break; // this parameter is done
      } catch (e) {
        console.warn("EA readings fetch failed", m["@id"], String(e));
        out.errored = true;
      }
    }
  }
  return out;
```

Add next to `MAX_CANDIDATES`:

```ts
const MAX_MEASURES_PER_PARAM = 3;
```

Leave the measures fetch above this block, and `fetchNRWSeries`, unchanged.

## Task 2 — no projection when there is no period ahead

Replace `project` in the Inference section:

```ts
// With no forecast figure there is nothing to project from: the gauge's own
// trend stands. A missing 7-day figure is likewise not a dry week.
// horizonDays = whole days from today to the target day (prompt 251). At 0 the
// forecast total is 0 by construction, not a dry forecast: the gauge is the
// answer. A rise with nothing more forecast passes its peak, so over a period
// ahead it projects recession, not "steady".
function project(
  current: Trend,
  ahead: number | null,
  recent: number | null,
  horizonDays: number,
): Trend | "spate risk" {
  if (horizonDays <= 0) return current;
  if (ahead === null) return current;
  if (ahead >= 25) return "spate risk";
  if (ahead >= 10) return "rising";
  if (ahead < 3) {
    if (current === "falling" || current === "rising" || (recent !== null && recent < 5)) return "falling";
    return "steady";
  }
  return current;
}
```

In the handler, step "4. Inference", replace the `project(...)` line with:

```ts
const todayIso = isoDate(new Date());
const horizonDays = date > todayIso
  ? Math.round((Date.parse(date) - Date.parse(todayIso)) / 86_400_000)
  : 0;
const projected = project(current, precip.forecast_rain_mm_ahead, precip.recent_rain_mm_7d, horizonDays);
```

(`fetchPrecip` uses the same `isoDate(new Date())` for "today", so the two agree.)
Nothing else in the Inference section changes.

## Task 3 — report what failed for the Itchen

On 2026-12-02 two signed-in calls for the River Itchen (`lat 51.063, lon -1.318`) for
today and today+7 returned `{"river_conditions":null,"unavailable_reason":"gauge_unreachable"}`.
That reason means at least one EA request failed or timed out from the Edge Function,
but the same requests succeed in 1–4 s from a UK machine. After deploying Tasks 1–2,
call the function once for that venue as a signed-in user and **paste into the reply
every `console.warn` line the call logged** (from the function's logs). Change nothing
because of what they show. If there are none, say so.

---

## Hard rules (unchanged from 212 and 250 — do not weaken)

- `requireUser(req, corsHeaders)` stays the **first** thing after the `OPTIONS` check,
  before the body is read. No anon or admin path. Do not touch `_shared/user_auth.ts`.
- No new environment variables, tables or external hosts. Keep `fetchWithTimeout`
  (15 s) on every outbound request, `MAX_CANDIDATES = 3`, `MAX_DISTANCE_KM = 30`.
- Keep the `venue_station_map` upsert exactly as it is.
- Every caught error keeps its `console.warn` / `console.error`. No `.catch(() => null)`
  and no empty `catch {}`.
- The response keeps every key it has today, including `unavailable_reason` from 250.
  No new keys.

## Reply checklist (fill in every line)

- [ ] T1 block replaced as given: `ordered()` instead of `pick()`; `-i-900-` first, daily max/min excluded; `MAX_MEASURES_PER_PARAM = 3`; next measure on an empty or failed series, `break` on the first with readings; `errored` still set on every failure
- [ ] T2 `project()` takes `horizonDays`, returns `current` at 0, rising + dry ahead → `falling`; handler computes `horizonDays` from `date`
- [ ] T3 the Itchen call's `console.warn` lines pasted (or "none")
- [ ] `requireUser` still first; no other function or file changed
- [ ] The function was **redeployed** (not just committed)
- [ ] Response log written to `lovable instructions/responses/251_response.md` (protocol 128)

---

## Verify (master side, after the reply — don't trust the apply log)

1. `pipelines\lovable_pull.bat`, then in `get-river-conditions/index.ts` grep:
   `MAX_MEASURES_PER_PARAM`, `-i-900-`, `(max|min)-86400`, `horizonDays`; confirm
   `pick(` is gone, `requireUser(req, corsHeaders)` comes before `req.json()`,
   `series.length - 8` is still there twice, and `catch(() => null)` finds nothing.
2. Auth on the deployed function: no header, `Bearer garbage`, anon key → all **401**.
3. As the test user (`TEST_USER_EMAIL` in `.env`; never Nick's or Alun's account):
   - **River Itchen** (`CS-ITCHEN`, `51.063, -1.318`), today → `river_conditions` is
     **not null** and has a `level` whose `latest_date` is within the last 5 days (EA's 15-minute series lag by up to ~5 days at some stations: on 2026-12-02 Abbey Mill ended 2026-11-27, Easton was current). A real
     venue, so a `venue_station_map` row being stored is expected.
   - **River Usk** (`PP-R-USK`, `51.8982, -3.29432`), today → `projected_trend` equals
     the driver's `trend` (`level.trend`, since the Usk gauge has no flow).
     Usk today+7 with `forecast_rain_mm_ahead < 3` and a rising level → `projected_trend`
     is `falling`; with 3–10 mm ahead → it equals the gauge trend.
   - Shetland (`probe-250-nowhere`, `60.5, -1.2`) → still `no_gauge`.
   - The 250 checks still hold: labels start `likely ` or `height and colour unknown`;
     `spooky` only when `recent_rain_mm_7d < 5`; `level.trend` is rising/falling
     exactly when `|level.delta_7d| > 0.05`.
4. Spot-check 5 more EA river venues from `venue_station_map` (`data_type = level_flow`,
   station ids starting `EA-`): count how many return conditions before and after.
   Before 251 most are expected to be null.

## Context

- Reference implementation and tests (already changed to match Task 2):
  `FishingDiary/src/lib/riverInference.ts` (`projectTrend`, now with `horizonDays`),
  `FishingDiary/__tests__/river_inference.test.ts` (23 pass). The app does not run
  that code for the card; this prompt is what changes the text the angler reads.
- Task 1 has no mirror in the app: measure selection happens only here.
- Not addressed: a series whose newest reading is several days old is still used
  and labelled from that date (`latest_date` is in the response). Rejecting stale
  series in favour of the next gauge is a possible follow-up.
- Still not addressed: the height band is a 7-day-rain proxy, not a measurement (needs
  a per-station normal range); the Python engine
  `scripts/tactical/_river_advice_engine.py` has its own projection and was not changed.
- Ownership: `venue_station_map` is written both by master (`push_weather.py`) and by
  this function. That is being resolved in `SUPABASE_SYNC_DESIGN.md` §2.4 (prompts 252+);
  this prompt deliberately leaves the upsert alone.
