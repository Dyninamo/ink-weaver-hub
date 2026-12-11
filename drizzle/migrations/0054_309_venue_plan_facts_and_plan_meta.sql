CREATE TABLE public.venue_plan_facts (
  venue_id text PRIMARY KEY,
  kind text,
  latitude double precision,
  longitude double precision,
  altitude_ft double precision,
  opens text,
  closes text,
  species text,
  seasons text,
  method_bans text,
  single_fly integer,
  boats integer,
  rules_line text,
  flags text,
  built_at text
);
REVOKE ALL ON public.venue_plan_facts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.venue_plan_facts TO anon, authenticated;
GRANT ALL ON public.venue_plan_facts TO service_role;
ALTER TABLE public.venue_plan_facts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Plan facts of venues the reader can see" ON public.venue_plan_facts
  FOR SELECT TO anon, authenticated
  USING ((select true) AND public.can_see_venue_id(venue_id));

INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_plan_facts') ON CONFLICT DO NOTHING;

ALTER TABLE public.advice_tactical_plans ADD COLUMN IF NOT EXISTS meta text;
ALTER TABLE public.species_hatch_calendar ADD COLUMN IF NOT EXISTS latitude_band text;
ALTER TABLE public.species_hatch_calendar ADD COLUMN IF NOT EXISTS evidence text;