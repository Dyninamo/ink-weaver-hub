-- 284: this database's default privileges gave anon and authenticated every right on the three
-- new tables (RLS alone was holding anon to 0 rows). The prompt says: no grant to anon, and
-- signed-in users read only.
revoke all on public.venue_catch_points, public.venue_depth_retrieve, public.venue_catch_times from anon;
revoke all on public.venue_catch_points, public.venue_depth_retrieve, public.venue_catch_times from authenticated;
grant select on public.venue_catch_points, public.venue_depth_retrieve, public.venue_catch_times to authenticated;