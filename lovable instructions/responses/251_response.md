# 251 — `get-river-conditions`: freshest gauge series first; today is not a projection

## Checklist
- [x] T1 block replaced as given: `ordered()` instead of `pick()` (`pick(` no longer in the file); `-i-900-` / `period === 900` ranked first, then `-m-86400-`, then any `period === 86400`; daily max/min excluded by `/-(max|min)-86400-/`; `MAX_MEASURES_PER_PARAM = 3` added next to `MAX_CANDIDATES`; `continue` to the next measure on an empty or failed series, `break` on the first with readings; `errored` still set on every failure (non-OK HTTP and exception), each with its existing `console.warn`.
- [x] T2 `project()` takes `horizonDays`, returns `current` when `horizonDays <= 0`, rising + dry ahead (`ahead < 3`) → `falling`; handler computes `todayIso` / `horizonDays` from `date` and passes it.
- [ ] T3 **NOT DONE.** The Itchen call could not be made as a signed-in user: no user was signed in to the preview when this ran, so the call returned 401 `Missing bearer token` before any gauge request. The function's log store returned no entries at all for `get-river-conditions` (no `console.warn` lines, but also no evidence of a completed call), so this is "not run", not "none".
- [x] `requireUser(req, corsHeaders)` still first after `OPTIONS`, before `req.json()`; no other function or file changed. The measures fetch above the T1 block and `fetchNRWSeries` are unchanged; `series.length - 8` still present twice; `venue_station_map` upsert untouched; no new env vars, tables, hosts or response keys.
- [x] Redeployed (`get-river-conditions`, source sha256 `678c941312d769a0813c190675f5491ac5ba3675a91c44611ada171c3c069045`).
- [x] Response log written (this file).

## File changed
- `supabase/functions/get-river-conditions/index.ts`

## Probes run after deploy
- No `Authorization` header → 401 `Missing bearer token`.
- `Bearer garbage` → 401 `Unauthorized`.

## Not run
- Every signed-in check: Itchen not-null with a recent `level.latest_date`, Usk today (`projected_trend` = gauge trend), Usk today+7, Shetland `no_gauge`, the 250 wording checks, and the 5-venue before/after count.
- No real venue was called, so nothing was written to `venue_station_map` by this prompt.

## Note
- The body parse is `req.json().catch(() => ({}))` (pre-existing, returns `{}` not `null`); a grep for `catch(() => null)` finds nothing.
