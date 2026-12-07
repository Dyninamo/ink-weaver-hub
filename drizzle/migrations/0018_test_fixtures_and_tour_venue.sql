-- 271: what test runs may write, so every stats writer can leave it out.
CREATE TABLE IF NOT EXISTS public.test_fixtures (
  kind text NOT NULL CHECK (kind IN ('user', 'venue')),
  id   text NOT NULL,
  note text,
  PRIMARY KEY (kind, id)
);
REVOKE ALL ON public.test_fixtures FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.test_fixtures TO authenticated;
GRANT ALL ON public.test_fixtures TO service_role;
ALTER TABLE public.test_fixtures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated read test_fixtures" ON public.test_fixtures FOR SELECT TO authenticated USING (true);

INSERT INTO public.test_fixtures (kind, id, note) VALUES
  ('user',  '04730c73-2460-49a0-bb02-81a15642ef73', 'fishtest_ci (master tour and probes)'),
  ('user',  '1ada04f4-c2d6-46b6-8e3b-5c6ca01c04e5', 'fishtest_ci2'),
  ('venue', 'TEST-TOUR',                           'Tour Test Water: master''s PWA tour only')
ON CONFLICT DO NOTHING;

-- 271: the tour's own venue. Type, size class, archetype, season and flags copied from AW-GRAFHAM;
-- no names, ids, contact details or URLs copied.
INSERT INTO public.venues_new (
  venue_id, name, full_name, level, water_type_id, region_id, country, county,
  latitude, longitude, aliases, search_text, is_searchable, display_context,
  has_reports, has_passport, has_diary, session_count, is_active, source,
  season_start_month, season_end_month, acreage, stillwater_size_class, archetype,
  is_day_ticket, is_season, is_syndicate, is_club, is_private
)
SELECT
  'TEST-TOUR', 'Tour Test Water', 'Tour Test Water', g.level, g.water_type_id, g.region_id, g.country, NULL,
  52.4500, -0.5500, '[]'::jsonb, 'tour test water test fixture large reservoir', true, 'Test fixture — Large Reservoir',
  false, false, false, 0, true, 'test_fixture',
  g.season_start_month, g.season_end_month, g.acreage, g.stillwater_size_class, g.archetype,
  g.is_day_ticket, g.is_season, g.is_syndicate, g.is_club, g.is_private
FROM public.venues_new g
WHERE g.venue_id = 'AW-GRAFHAM'
ON CONFLICT (venue_id) DO NOTHING;