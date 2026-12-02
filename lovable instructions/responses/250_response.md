# 250 — `get-river-conditions`: band-aware advice, stage trend, null reason

## Checklist
- [x] T1 Inference section replaced verbatim from the prompt: `LEVEL_MOVE_M`, `bandOf`, `BAND_TEXT`, 3-argument `trendOf`, `project` returns `current` when `ahead === null`, 2-argument `adviceFor`.
- [x] T1 handler: `driverKind` passed to `trendOf`; `"level"` / `"flow"` passed in the response object; `adviceFor(projected, precip.recent_rain_mm_7d)`.
- [x] T2 `errored` returned by `fetchEASeries` and `fetchNRWSeries` (set at all six logged failure points, existing `console.warn` kept); `anyErrored` tracked in both loop branches; `chosen` takes only `level` and `flow`; `unavailable_reason` on both null responses (`no_gauge` / `gauge_unreachable`).
- [x] `requireUser` still first, before `req.json()`; `series.length - 8` still present twice; no other function or file changed.
- [x] Redeployed.

## File changed
- `supabase/functions/get-river-conditions/index.ts`

## Probes run
- No `Authorization` → 401; anon key as bearer → 401.
- **Not run:** signed-in probes (400 without `lat`, Shetland `no_gauge`, Usk / Itchen wording checks). No real venue was probed, so nothing was written to `venue_station_map`.
