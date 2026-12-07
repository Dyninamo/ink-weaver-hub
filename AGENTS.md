
- Users never write `reference_data` directly: the client calls the `record_reference_value` RPC (add or +1 only). Why: direct insert/update policies let any signed-in user rewrite shared suggestions.
- Share tokens (`share_links`, `shared_reports`) are resolved only via `get_share_link` or service-role edge functions, never by a public SELECT policy. Why: a public read exposes every token.
- Keep `report_method_rankings.method` as a synchronized compatibility alias for `method_name`, retain its existing primary key, and normalize either name in `sync_stage`; this preserves deployed readers, legacy upserts, and either publisher key registration.
- Keep transactional database regression checks in `supabase/tests` and run them through privileged migrations with deliberate rollback of test writes; this exercises publishing functions without retaining test data or exposing admin credentials.
- `harvested_events`, `stocking_records` and `angler_type_weights` have no anon/authenticated access; the client reads report excerpts only through the `get_recent_venue_reports` RPC (signed-in, one venue, date and text). Why: a public SELECT policy exposes every row and source field.
- In `get-venue-advice`, keep the pre-261 queries, filters and cache key selectable through the `MATCH_V2` constant; flipping it is the documented rollback, so new matching code must not delete the old path.
