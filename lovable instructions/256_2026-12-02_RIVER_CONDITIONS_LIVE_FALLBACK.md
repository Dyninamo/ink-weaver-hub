# 256 — `get-river-conditions`: fall back to the EA's live readings when hydrology is empty or behind

**Date:** 2026-12-02
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** Royalty Fishery (Hampshire Avon) returns `no_gauge` after 251 and 254:
its gauges' hydrology series are empty. The same gauge is live on the EA's
flood-monitoring API (Knapp Mill, station `43118`: 15-minute levels, latest
reading 30 minutes old when checked on 2026-12-02 17:30Z). Read from the mirror
after 254 was applied.

One file: `supabase/functions/get-river-conditions/index.ts`. **Do all four tasks.**
Do not change any other function, table, migration or PWA page.

## Background (no action)

The EA publishes the same gauges through two APIs:

| API | URL base | What it has |
|---|---|---|
| Hydrology (used today) | `environment.data.gov.uk/hydrology/id/stations/{hydrology_id}` | Long history; the 15-minute series can be empty or weeks behind for some gauges |
| Flood monitoring (live) | `environment.data.gov.uk/flood-monitoring/id/stations/{flood_mon_id}` | The last ~4 weeks of 15-minute readings, normally within the hour |

`station_registry.flood_mon_id` holds the flood-monitoring id. As of 2026-12-02 it is
filled for **2,317 EA gauges** (was 62). Master links them by the EA's own gauge code
and republishes the table weekly. No schema change is needed.

## Task 1 — read `flood_mon_id` from the registry

Add `flood_mon_id` to **both** `station_registry` selects (the bounding-box query and
the lazy `.eq("station_id", …)` lookup), and add `flood_mon_id: string | null;` to the
`RegistryRow` type.

## Task 2 — fetch the live series

Add this function next to `fetchEASeries` (same file). It returns the same
`SeriesResult` shape, so the rest of the function does not change.

```ts
// ---------- EA flood monitoring (live) ----------
// Prompt 256. Only river stage counts as a level: downstream stage, tidal level
// and groundwater are different things. Readings are bucketed to daily means,
// the same way fetchEASeries does it.
async function fetchFloodMonSeries(floodMonId: string): Promise<SeriesResult> {
  const out: SeriesResult = { errored: false };
  const since = `${daysAgo(14)}T00:00:00Z`;
  let items: { dateTime: string; value: unknown; measure: string }[] = [];
  try {
    const r = await fetchWithTimeout(
      `https://environment.data.gov.uk/flood-monitoring/id/stations/${encodeURIComponent(floodMonId)}/readings?_sorted&since=${since}&_limit=10000`,
    );
    if (!r.ok) {
      console.warn("EA flood-monitoring HTTP", r.status, floodMonId);
      out.errored = true;
      return out;
    }
    items = ((await r.json()).items ?? []);
  } catch (e) {
    console.warn("EA flood-monitoring fetch failed", floodMonId, String(e));
    out.errored = true;
    return out;
  }
  for (const param of ["level", "flow"] as const) {
    const isParam = (m: string) => param === "level"
      ? /-level-stage-/.test(m)
      : /-flow-/.test(m);
    // Prefer instantaneous ("-i-") readings over means when a station has both.
    const measures = [...new Set(items.map((it) => it.measure).filter(isParam))]
      .sort((a, b) => Number(!/-i-/.test(a)) - Number(!/-i-/.test(b)));
    const m = measures[0];
    if (!m) continue;
    const byDay = new Map<string, { sum: number; n: number }>();
    for (const it of items) {
      if (it.measure !== m || typeof it.value !== "number") continue;
      const day = it.dateTime.slice(0, 10);
      const cur = byDay.get(day) ?? { sum: 0, n: 0 };
      cur.sum += it.value;
      cur.n += 1;
      byDay.set(day, cur);
    }
    const series = [...byDay.entries()]
      .map(([d, v]) => ({ d, v: v.sum / v.n }))
      .sort((a, b) => (a.d < b.d ? -1 : 1));
    if (series.length === 0) continue;
    const latest = series[series.length - 1];
    const sevenBack = series.length >= 8 ? series[series.length - 8].v : null;
    out[param] = {
      latest_value: latest.v,
      latest_date: latest.d,
      delta_7d: sevenBack !== null ? latest.v - sevenBack : null,
      n_days: series.length,
      unit: param === "level" ? "m" : "m³/s",
    };
  }
  return out;
}
```

## Task 3 — use it when hydrology is empty or behind

Add this helper below `fetchFloodMonSeries`. For each parameter it keeps the
hydrology summary unless the live one is newer or hydrology has none. It calls the
live API **only** when hydrology is missing a parameter or its latest day is older
than yesterday, so a gauge whose hydrology is current costs no extra request.

```ts
// Prompt 256: hydrology first; the live API fills a parameter that is missing or stale.
async function fetchEAWithLiveFallback(
  hydrologyId: string | null,
  floodMonId: string | null,
): Promise<SeriesResult & { feed: "ea_hydrology" | "ea_flood_monitoring" }> {
  const hyd = hydrologyId ? await fetchEASeries(hydrologyId) : { errored: false } as SeriesResult;
  const yesterday = daysAgo(1);
  const stale = (s?: SeriesSummary) => !s || !s.latest_date || s.latest_date < yesterday;
  if (!floodMonId || (!stale(hyd.level) && !stale(hyd.flow))) {
    return { ...hyd, feed: "ea_hydrology" };
  }
  const live = await fetchFloodMonSeries(floodMonId);
  const newer = (a?: SeriesSummary, b?: SeriesSummary) =>
    b && (!a || (b.latest_date ?? "") > (a.latest_date ?? "")) ? b : a;
  const level = newer(hyd.level, live.level);
  const flow = newer(hyd.flow, live.flow);
  const usedLive = (level && level === live.level) || (flow && flow === live.flow);
  return {
    level,
    flow,
    // Errored only if nothing came back from either API.
    errored: !(level || flow) && (hyd.errored || live.errored),
    feed: usedLive ? "ea_flood_monitoring" : "ea_hydrology",
  };
}
```

Then in step **1c**, replace **both** EA calls (`fetchEASeries(one.hydrology_id ?? "")`
and `fetchEASeries(reg.hydrology_id ?? "")`) with
`fetchEAWithLiveFallback(one.hydrology_id, one.flood_mon_id)` and
`fetchEAWithLiveFallback(reg.hydrology_id, reg.flood_mon_id)`. The NRW branch is
unchanged. A gauge with no `hydrology_id` but a `flood_mon_id` must still be tried.

## Task 4 — say which feed answered

Keep the chosen feed on `chosen` (`feed: "ea_hydrology" | "ea_flood_monitoring" | "nrw"`;
NRW candidates are `"nrw"`), and add it to the response's `station` object:

```ts
station: {
  label: …, river: …, distance_km: …, source: chosen.reg.source,
  feed: chosen.feed,   // prompt 256
},
```

Nothing else in the response changes. The PWA ignores the new field. It is there so a
probe can tell which API answered.

## Verify (Lovable: report each with the evidence)

1. **Royalty Fishery now gets conditions.** Call the function signed in (any user) with
   `{ "venue_name": "Royalty Fishery", "lat": 50.737, "lon": -1.777 }`.
   Expect `river_conditions` not null, `station.label = "Knapp Mill"`,
   `station.feed = "ea_flood_monitoring"`, `level.latest` a number. (The nearest
   gauge, Christchurch, is tidal on the live API and must be skipped.) Paste the
   `station` and `level` objects.
2. **A hydrology-only gauge is unchanged.** Same call with
   `{ "venue_name": "River Itchen", "lat": 51.063, "lon": -1.318 }`: expect
   `station.label = "Abbey Mill"` and `station.feed = "ea_hydrology"`, as after 254
   (Abbey Mill has no live twin). Paste the `station` object.
3. **No creds:** the same call with no `Authorization` header returns 401.
4. List every line changed, by task.

## Not in scope

- No table, column, RLS or migration change (`flood_mon_id` already exists and is filled).
- No change to the NRW path, the gauge search, the precipitation call or the inference.
