# 339 — River response venue fact

Applied and deployed `get-venue-advice`.

Migration `0071_339_river_response_venue_fact.sql`:
```sql
ALTER TABLE public.venue_plan_facts ADD COLUMN response text CHECK (response IN ('groundwater','rain_fed'));
```
Nullable column verified in the live schema; generated types refreshed; no access-rule changes. Master supplies values on the next publish.

Changed `get-venue-advice/day.ts` and `index.ts`: the existing facts read passes the venue response into the day classifier; null preserves the water-type default. Added adapter and whole-handler tests in `day.test.ts` and `safety_handler.test.ts`: limestone groundwater high/rising returns river_high, limestone null returns river_rising, chalk null returns river_high; plans remain.

All shared and venue-advice unit tests pass. Typecheck: build OK. Independent review: clean, no findings. Unit tests only; Claude probes live afterwards.

340 and 341 are held: their six master engine/data/case files are absent from this repository and the uploads. No substitute code generated.

Credits this request used: 1.80 recorded at the check, not the final total (covers this combined request).
Credits remaining on the account: 38.81 at the check.
