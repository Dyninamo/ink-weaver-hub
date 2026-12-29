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
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_gauge') ON CONFLICT DO NOTHING;