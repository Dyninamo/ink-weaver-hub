# 321 response — 29 December 2026

Applied and `get-river-conditions` deployed. No test login, live gauge call or browser check was run.

## Files changed
- `supabase/functions/get-river-conditions/mapping.ts`: master's gauge decision, unavailable reason and exact-name venue resolver; removed `mayPersistMapping`.
- `supabase/functions/get-river-conditions/index.ts`: venue-id decisions, mapped-only candidates, early explicit none, resolved-id chalk rule, gauge source fields and no discovered-map writes.
- `src/lib/gaugeMap.test.ts`, `src/lib/prompt306.test.ts`, `supabase/functions/AGENTS.md`, roadmap, generated database types and migration metadata.
- `drizzle/migrations/0065_321_venue_gauge.sql`:

```sql
CREATE TABLE public.venue_gauge (
  venue_id text PRIMARY KEY,
  station_id text,
  status text NOT NULL CHECK (status IN ('mapped', 'none', 'review')),
  reason text,
  river text,
  river_km real,
  params text,
  catchment text,
  decided_by text NOT NULL,
  decided_at text NOT NULL,
  CONSTRAINT venue_gauge_station_iff_mapped CHECK ((status = 'mapped') = (station_id IS NOT NULL))
);
REVOKE ALL ON public.venue_gauge FROM PUBLIC, anon, authenticated;
ALTER TABLE public.venue_gauge ENABLE ROW LEVEL SECURITY;
CREATE POLICY venue_gauge_read ON public.venue_gauge FOR SELECT TO anon, authenticated USING (public.can_see_venue_id(venue_id));
GRANT SELECT ON public.venue_gauge TO anon, authenticated;
GRANT ALL ON public.venue_gauge TO service_role;
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_gauge') ON CONFLICT DO NOTHING;```

Read-back: **0 map rows**, publishing allow-list registered once, RLS enabled, anonymous SELECT allowed through venue visibility, authenticated INSERT/UPDATE/DELETE denied. Master must publish `venue_gauge` before mapped/none behaviour appears for real venues; an empty table intentionally keeps the legacy path.

## Verification
- **402/402 Vitest tests**, including **23 gauge-map**, **19 prompt 306**, **12 unchanged river-band** and **3 unchanged reading-date** tests.
- Candidate tests execute the deployed candidate block: mapped selects only its own station even outside the registry box; nearby/old-name fallbacks occur only in legacy. Explicit none returns before registry/rain calls.
- Latest platform **typecheck OK**; `git diff --check` clean. The `const out: Json` response-builder block is byte-identical to the prior commit.
- Independent review: **0 critical, 0 high**. Deployment accepted. Live service probes remain Claude's task.

## Differences
- Read policy uses `can_see_venue_id(venue_id)` rather than `true`, to preserve existing hidden-test/provisional-venue rules. Revocation is immediately after table creation. No other schema changes, no drops, no seeded map rows and no publishing-service changes.
- The two new venue/name-decision lookups use the verified caller's Authorization header, so the service-role key cannot bypass venue visibility for those reads; registry/weather calls retain the existing service client. Authentication remains first and unchanged.
- Legacy's early empty-candidate response also includes `gauge_source: "legacy"`. Successful responses place source inside `river_conditions`; unavailable responses place it alongside the reason, as requested.
- `persist` fields remain on candidates/chosen rows as requested, but there is no longer any store step. No lint run was made; typecheck does not object.
- CORS uses the SDK's npm import. Production bundle generation was not separately run; verification used platform typecheck and the complete unit suite.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
