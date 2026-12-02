# 254 — `get-river-conditions`: name ourselves to the EA API; search every nearby gauge, once each

**Date:** 2026-12-02
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** 251 Task 3. The function's logs for five signed-in calls showed 18 lines,
every one `EA measures HTTP 403`. Read from the mirror at `0d7ac14` (251 applied).
(252 and 253 are reserved for the Supabase sync work.)

One file: `supabase/functions/get-river-conditions/index.ts`. **Do all three tasks.**
Do not change any other function, table, migration or PWA page.

## What is wrong

1. **The Environment Agency API refuses this function.** Every EA request from the
   Edge Function gets **HTTP 403**, so every English river with no Welsh (NRW) gauge
   nearby returns `gauge_unreachable`. Tested from outside Supabase on 2026-12-02,
   with the same station URL each time:

   | `User-Agent` sent | EA answer |
   |---|---|
   | `Deno/2.1.4` (what the Edge Runtime sends by default) | **403**, every time, on `measures.json` and on `readings.json` |
   | `Deno/2.0.0`, `Deno/2.5.6`, `Deno/1.46.3`, none, `curl`, `Mozilla/5.0` | 200 |
   | `itscatching-river-conditions/1.0 (+https://itscatching.uk)` | 200 |

   So EA blocks that one runtime string, presumably because many Supabase projects share it.
   The fix is to send our own `User-Agent` on every outbound request.

2. **Only 1,000 of 6,697 gauges are ever searched.** The `station_registry` query has no
   filter beyond "has level or flow", so PostgREST's 1,000-row cap returns an arbitrary
   1,000 rows UK-wide, and a venue whose nearby gauges fall outside them can never
   find one. For the River Itchen the capped query sees 3 stations within 30 km; there
   are 388.

3. **The same gauge can fill several of the three candidate slots.** The registry holds
   some stations twice under different `station_id`s with the same `hydrology_id`
   (e.g. `EA-E12513` and `EA-6451379c-…`, both Abbey Mill). The logs show two calls
   trying one station twice among their three.

---

## Task 1 — send our own User-Agent on every outbound request

Replace `fetchWithTimeout` with:

```ts
// The Environment Agency API answers 403 to the Edge Runtime's default
// "Deno/2.1.4" user agent (prompt 254). Name ourselves on every request.
const USER_AGENT = "itscatching-river-conditions/1.0 (+https://itscatching.uk)";

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers = new Headers(init?.headers);
    if (!headers.has("User-Agent")) headers.set("User-Agent", USER_AGENT);
    return await fetch(url, { ...init, headers, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}
```

Every outbound call in the file already goes through `fetchWithTimeout` (EA, NRW,
Open-Meteo). Do not add a second fetch path. The NRW call's own
`X-Requested-With` header is kept, because the headers it passes are merged.

## Task 2 — search only the gauges near the venue

In step "1b", replace the registry query:

```ts
    const { data: registry } = await supabase
      .from("station_registry")
      .select("station_id, source, hydrology_id, nrw_station_id, nrw_parameter_ids, river_name, latitude, longitude, has_level, has_flow, station_name, status")
      .or("has_level.eq.true,has_flow.eq.true")
      .not("latitude", "is", null)
      .not("longitude", "is", null);
```

with:

```ts
    // Only gauges inside a box around the venue (prompt 254). Without it the
    // query returned an arbitrary 1,000 of ~6,700 gauges (the PostgREST row
    // cap), so many venues never saw their nearest one. The exact 30 km test
    // below still applies; the box only has to contain the circle.
    const latPad = MAX_DISTANCE_KM / 111;
    const lonPad = MAX_DISTANCE_KM / (111 * Math.max(Math.cos(lat * Math.PI / 180), 0.2));
    const { data: registry, error: registryErr } = await supabase
      .from("station_registry")
      .select("station_id, source, hydrology_id, nrw_station_id, nrw_parameter_ids, river_name, latitude, longitude, has_level, has_flow, station_name, status")
      .or("has_level.eq.true,has_flow.eq.true")
      .gte("latitude", lat - latPad)
      .lte("latitude", lat + latPad)
      .gte("longitude", lon - lonPad)
      .lte("longitude", lon + lonPad);
    if (registryErr) console.warn("station_registry lookup failed", registryErr.message);
```

## Task 3 — one candidate slot per physical gauge

1. Directly after the `ranked` chain (after its `.sort(...)`), add:

   ```ts
   // The registry lists some gauges twice under different station_ids
   // (prompt 254). One candidate slot per physical gauge.
   const gaugeKey = (s: Json) =>
     `${s.source}:${s.hydrology_id ?? s.nrw_station_id ?? s.station_id}`;
   const seenGauges = new Set<string>();
   const rankedUnique = ranked.filter((s) => {
     const k = gaugeKey(s);
     if (seenGauges.has(k)) return false;
     seenGauges.add(k);
     return true;
   });
   ```

2. In the code that builds `candidates` (from `if (candidates.length === 0) {` to the end
   of its `else` branch), use `rankedUnique` everywhere it uses `ranked`.
3. In the `else` branch (a mapped station is already the first candidate), also skip a
   ranked gauge that is the **same physical gauge** as one already chosen:

   ```ts
      const usedGauges = new Set(
        candidates.map((c) => {
          const r = (registry ?? []).find((x: Json) => x.station_id === c.station_id);
          return r ? gaugeKey(r) : `id:${c.station_id}`;
        }),
      );
      for (const s of rankedUnique) {
        if (candidates.length >= MAX_CANDIDATES) break;
        if (candidates.some((c) => c.station_id === s.station_id) || usedGauges.has(gaugeKey(s))) continue;
        usedGauges.add(gaugeKey(s));
        candidates.push({
          station_id: s.station_id as string,
          distance_km: s._dist,
          match_type: "fallback",
          persist: false,
        });
      }
   ```

Keep the `no_gauge` early return keyed on `rankedUnique.length === 0`.

---

## Hard rules (unchanged — do not weaken)

- `requireUser(req, corsHeaders)` stays the **first** thing after `OPTIONS`, before the
  body is read. No anon or admin path. Do not touch `_shared/user_auth.ts`.
- No new environment variables, tables or external hosts. Keep `FETCH_TIMEOUT_MS`
  (15 s), `MAX_CANDIDATES = 3`, `MAX_DISTANCE_KM = 30`, `MAX_MEASURES_PER_PARAM = 3`,
  and everything 250/251 changed (inference, `unavailable_reason`, `errored`).
- Keep the `venue_station_map` upsert exactly as it is.
- Every caught error keeps its `console.warn` / `console.error`. No `.catch(() => null)`,
  no empty `catch {}`.
- The response keeps exactly the keys it has today.

## Reply checklist (fill in every line)

- [ ] T1 `USER_AGENT` constant; `fetchWithTimeout` sets it unless the caller set one; no other fetch path
- [ ] T2 registry query bounded by `latPad`/`lonPad`; `registryErr` logged
- [ ] T3 `gaugeKey`, `rankedUnique` used for all candidate building; mapped branch skips the same physical gauge
- [ ] `requireUser` still first; no other function or file changed
- [ ] The function was **redeployed**
- [ ] After deploying, **one signed-in call** for River Itchen (`51.063, -1.318`, today): paste the response's `station` and `level`, and every `console.warn` it logged (or "none")
- [ ] Response log written to `lovable instructions/responses/254_response.md` (protocol 128)

---

## Verify (master side, after the reply — don't trust the apply log)

1. `pipelines\lovable_pull.bat`; grep `USER_AGENT`, `latPad`, `rankedUnique`, `gaugeKey` in
   the function; confirm `requireUser` precedes `req.json()` and `MAX_MEASURES_PER_PARAM` /
   `horizonDays` (251) are still present.
2. Auth: no header / `Bearer garbage` / anon key → **401**.
3. As the test user (`TEST_USER_EMAIL`), today's date:
   - **River Itchen** (`51.063, -1.318`) → `river_conditions` not null, from an EA station in
     Winchester (Abbey Mill, Winchester Guildhall or St Bedes).
   - The three that failed on 2026-12-02 (**29 Monkland - Arrow**, **Hindwell - Knill**,
     **High Coniscliffe**, real coordinates from `venues_new`) → not null, or `no_gauge`.
     Never `gauge_unreachable` unless EA itself is down.
   - **River Usk** (`51.8982, -3.29432`) → still the NRW gauge Llandetty, `level.trend` rising
     while `delta_7d > 0.05` (251 behaviour unchanged).
   - Shetland (`probe-250-nowhere`, `60.5, -1.2`) → still `no_gauge`.
4. Count across all 54 EA-mapped venues in `venue_station_map`: how many return conditions
   (expected: almost all; on 2026-12-02 most returned `gauge_unreachable`).

## Context

- Measured with `curl -A '<agent>'` against
  `https://environment.data.gov.uk/hydrology/id/stations/01d20c0f-8352-412f-8416-6a164f2381f4/measures.json`
  on 2026-12-02 (Easton, River Itchen). `Deno/2.1.4` → 403 three times; every other agent → 200.
- Simulation of Task 2 + 3 for the River Itchen against Supabase `station_registry`
  (anon read): the box returns 388 rows (not capped), and the three distinct nearest gauges
  are Abbey Mill 0.6 km, Winchester Guildhall 0.7 km, St Bedes 0.7 km. The capped query
  saw only Abbey Mill and Easton (listed twice).
- Not addressed: EA could block our named agent too. If it does, the 403 lines will say
  so and the agent string becomes the place to add a contact address.
