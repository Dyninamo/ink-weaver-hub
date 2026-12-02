# 256 response — get-river-conditions live fallback

**Applied:** 2026-12-02. One file changed: `supabase/functions/get-river-conditions/index.ts`. Redeployed
(source sha256 `11666d6d43186c4e127c04910dcafa7b077196d41ab43dba249ca8ee6aa6517b`). No table, migration or PWA change.

## Lines changed, by task (line numbers in the file as deployed)

**Task 1 — read `flood_mon_id`**
- L531,634 — `flood_mon_id` added to both `station_registry` selects (bounding-box query, lazy `.eq("station_id", …)` lookup).
- L616 — `flood_mon_id: string | null;` added to `RegistryRow`.

**Task 2 — `fetchFloodMonSeries`**
- L160–L216 — inserted verbatim from the prompt, directly after `fetchEASeries` and before the NRW section.

**Task 3 — `fetchEAWithLiveFallback`**
- L218–L242 — inserted verbatim from the prompt, below `fetchFloodMonSeries`.
- L641 — replaces `fetchEASeries(one.hydrology_id ?? "")`.
- L651 — replaces `fetchEASeries(reg.hydrology_id ?? "")`.

**Task 4 — feed**
- L625 — `feed` added to the type of `chosen`.
- L640,650 — the two NRW calls are wrapped as `{ ...(await fetchNRWSeries(…)), feed: "nrw" as const }`. The NRW fetch itself is unchanged; this only tags the result.
- L644,654 — `feed: series.feed` added to both `chosen = { … }` assignments.
- L703 — `feed: chosen.feed` added to the response's `station` object.

Nothing else was touched: gauge search, precipitation call, inference and `fetchEASeries`/`fetchNRWSeries` bodies are as before.

## Verify

1. **Royalty Fishery — NOT RUN.** Nobody was signed in to the preview; the call returned
   `401 {"error":"Missing bearer token"}`, so there is no `station` / `level` object to paste.
   What I could check without a sign-in (not a substitute for the call):
   - Registry candidates in order of distance from 50.737, -1.777: Christchurch (`EA-43106`, 0.78 km, hydrology `E03560A`, flood_mon `43106`),
     Knapp Mill (1.26 km, hydrology `0147a8fb-fb06-4f3e-bdcd-01ed17d6af3f`, flood_mon `43118`), Iford Bridge (2.10 km, flood_mon `43215`).
     No `venue_station_map` row exists for Royalty Fishery, so these are the three candidates tried.
   - Christchurch: hydrology measures are dissolved oxygen / temperature / conductivity only (no level or flow); its live feed
     holds only `43106-level-tidal_level-i-15_min-mAOD`, which the `-level-stage-` test does not match. It yields nothing and is skipped.
   - Knapp Mill live feed, fetched from the sandbox with the function's user agent: 1,412 readings in 14 days, single measure
     `43118-level-stage-i-15_min-mASD`, latest 2026-12-02T17:30:00Z = 0.339. Level only — the live feed has no flow measure for this station.
2. **River Itchen — NOT RUN** (same 401). Its stored mapping is still `EA-6451379c-df53-43db-b426-56e305d00808` (same_river_auto, 0.62 km).
3. **No creds — DONE.** POST with no `Authorization` header returns 401.
4. **Lines changed** — listed above.

## Notes

- `deno check` on the file reports 11 errors, all present before this change (10 from the untyped registry rows in the
  ranking code, 1 in `_shared/env.ts`). None are in the lines added or changed here. The deploy succeeded.
- When a venue has a stored mapping to a gauge outside the bounding box, the lazy lookup now also carries `flood_mon_id`, so it gets the same fallback.
