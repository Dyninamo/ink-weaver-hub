# 254 — `get-river-conditions`: name ourselves to the EA API; search every nearby gauge, once each

## Checklist
- [x] T1 `USER_AGENT` constant (`itscatching-river-conditions/1.0 (+https://itscatching.uk)`); `fetchWithTimeout` builds `new Headers(init?.headers)` and sets `User-Agent` unless the caller set one; it is still the only `fetch(` in the file (EA, NRW, Open-Meteo all go through it; NRW's `X-Requested-With` is merged, not replaced).
- [x] T2 registry query bounded by `latPad` / `lonPad` (the two `.not(... "is", null)` filters replaced by the four `gte`/`lte` bounds, as given); `registryErr` logged with `console.warn("station_registry lookup failed", ...)`.
- [x] T3 `gaugeKey` and `rankedUnique` added directly after the `ranked` sort; `rankedUnique` used for the `no_gauge` early return, `top`, the fallback `slice(1, MAX_CANDIDATES)` and the mapped-branch loop; the mapped branch builds `usedGauges` and skips a ranked gauge that is the same physical gauge as one already chosen. `ranked` now appears only in its own definition and in the `rankedUnique` filter.
- [x] `requireUser(req, corsHeaders)` still first after `OPTIONS`, before `req.json()`; no other function, table, migration or page changed.
- [x] Redeployed (`get-river-conditions`, source sha256 `7495e028fbec530b678f06379fc85f6f009501060822bb9bf2df2b563873031f`).
- [ ] Signed-in River Itchen call: **NOT DONE.** No user was signed in to the preview when this ran, so the call (`51.063, -1.318`, 2026-12-02) returned 401 `Missing bearer token` before the registry or any gauge was touched. No `station` / `level` to paste and no `console.warn` lines exist for it. This is "not run", not "none".
- [x] Response log written (this file).

## File changed
- `supabase/functions/get-river-conditions/index.ts`

## Probes run after deploy
- No `Authorization` header → 401 `Missing bearer token`.
- `Bearer garbage` → 401 `Unauthorized`.
- Database check of the Task 2 box for the River Itchen (`51.063, -1.318`, same pads, same `has_level OR has_flow` filter): **388 rows**, under the 1,000 cap, matching the prompt's simulation; **382 distinct physical gauges** by the Task 3 key, i.e. 6 duplicate rows in that box.

## Not verified
- That EA now answers 200 to the named agent from the Edge Runtime. Nothing here exercised an EA request.
- Every signed-in check under "Verify": Itchen from a Winchester station, the three that failed on 2026-12-02, River Usk (251 behaviour), Shetland `no_gauge`, and the 54-venue count.

## Unchanged
- `FETCH_TIMEOUT_MS`, `MAX_CANDIDATES`, `MAX_DISTANCE_KM`, `MAX_MEASURES_PER_PARAM`, the 250/251 inference, `unavailable_reason`, `errored`, the `venue_station_map` upsert, every `console.warn` / `console.error`, and the response keys.
