CREATE TABLE public.gauge_bands (
  station_id text PRIMARY KEY,
  parameter text NOT NULL CHECK (parameter IN ('flow_m3s', 'level_m')),
  p25 real, p75 real, p90 real, p97 real, days integer, from_date date, to_date date,
  half_life_days real, built_at timestamptz);
REVOKE ALL ON public.gauge_bands FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gauge_bands TO anon, authenticated;
GRANT ALL ON public.gauge_bands TO service_role;
ALTER TABLE public.gauge_bands ENABLE ROW LEVEL SECURITY;
CREATE POLICY gauge_bands_read ON public.gauge_bands FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('gauge_bands'), ('venue_slices') ON CONFLICT DO NOTHING;
ALTER TABLE public.venue_plan_facts ADD COLUMN IF NOT EXISTS closed_days jsonb;