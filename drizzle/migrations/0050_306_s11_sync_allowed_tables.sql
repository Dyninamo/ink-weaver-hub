-- 306 S11: publish-table writes only master's tables.
CREATE TABLE public.sync_allowed_tables (table_name text PRIMARY KEY);
REVOKE ALL ON public.sync_allowed_tables FROM PUBLIC, anon, authenticated;
ALTER TABLE public.sync_allowed_tables ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.sync_allowed_tables TO service_role;

INSERT INTO public.sync_allowed_tables (table_name) VALUES
  ('advice_tactical_plans'),('catch_return_fish'),('catch_returns'),('flies'),('fly_monthly_availability'),
  ('fly_species'),('fly_species_link'),('fly_thumbnails'),('fly_types'),('fly_water_type_monthly'),
  ('fly_water_types'),('method_aliases'),('method_canonical'),('pattern_discovery_meta'),('pattern_fly_conditions'),
  ('pattern_hatch_weather'),('pattern_weather_effects'),('regions'),('report_advice_confidence'),('report_condition_fly_rankings'),
  ('report_method_rankings'),('report_seasonal_fly_rankings'),('report_sources'),('report_venue_profiles'),('reports_enriched'),
  ('retrieves'),('rigs'),('river_advice_confidence'),('river_condition_modifiers'),('river_fly_recommendations'),
  ('river_recommendation_lookup'),('river_regional_defaults'),('river_seasonal_baselines'),('river_seasonal_flies'),('river_section_profiles'),
  ('river_species_composition'),('rods'),('session_venue_map'),('source_venue_map'),('species_hatch_calendar'),
  ('station_registry'),('stillwater_advice_confidence'),('stillwater_condition_modifiers'),('stillwater_fly_rankings'),('stillwater_fly_recommendations'),
  ('stillwater_seasonal_baselines'),('stillwater_venue_profiles'),('stocking_records'),('venue_catch_points'),('venue_catch_times'),
  ('venue_clubs'),('venue_depth_retrieve'),('venue_spots'),('venues_new'),('water_types'),
  ('weather_youtube'),('wt_advice_confidence'),('wt_advice_profiles'),('wt_condition_advice'),('wt_monthly_fly_advice'),
  ('wt_monthly_method_advice'),('wt_narrative_advice'),('wt_seasonal_overview'),('wt_where_to_fish'),('sync_probe');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.sync_allowed_tables) <> 65 THEN
    RAISE EXCEPTION '306 S11: expected 65 allowed tables';
  END IF;
END $$;

-- The three functions keep their bodies; one check is added to each (the existing definition is
-- read, the check is inserted at a fixed line, and the function is re-created; grants are kept).
DO $$
DECLARE d text; anchor text; chk text;
BEGIN
  -- sync_register
  d := pg_get_functiondef('public.sync_register(text,text[],text,boolean,jsonb)'::regprocedure);
  anchor := 'if p_table in (''sync_targets'', ''sync_runs'', ''sync_staging'') then';
  chk := 'if not exists (select 1 from sync_allowed_tables a where a.table_name = p_table) then' || E'\n'
      || '    raise exception ''% is not a publishable table'', p_table;' || E'\n'
      || '  end if;' || E'\n  ';
  IF (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 THEN
    RAISE EXCEPTION '306 S11: sync_register anchor not found once';
  END IF;
  EXECUTE replace(d, anchor, chk || anchor);

  -- sync_begin
  d := pg_get_functiondef('public.sync_begin(text)'::regprocedure);
  anchor := 'if not exists (select 1 from sync_targets where table_name = p_table) then';
  IF (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 THEN
    RAISE EXCEPTION '306 S11: sync_begin anchor not found once';
  END IF;
  EXECUTE replace(d, anchor, chk || anchor);

  -- sync_finish
  d := pg_get_functiondef('public.sync_finish(uuid,integer,boolean)'::regprocedure);
  anchor := 'USING (table_name) WHERE r.run_id = p_run;';
  chk := E'\n' || '  IF NOT EXISTS (SELECT 1 FROM sync_allowed_tables a WHERE a.table_name = t.table_name) THEN' || E'\n'
      || '    RAISE EXCEPTION ''% is not a publishable table'', t.table_name;' || E'\n'
      || '  END IF;';
  IF (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 THEN
    RAISE EXCEPTION '306 S11: sync_finish anchor not found once';
  END IF;
  EXECUTE replace(d, anchor, anchor || chk);
END $$;

-- assertions
DO $$
DECLARE n text; t public.sync_targets%rowtype; raised boolean; f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['sync_register','sync_begin','sync_finish'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = f
                     AND pg_get_functiondef(p.oid) LIKE '%is not a publishable table%') THEN
      RAISE EXCEPTION '306 S11: % has no allow-list check', f;
    END IF;
  END LOOP;
  FOREACH n IN ARRAY ARRAY['app_admins','admin_access_log','test_fixtures','fishing_sessions','user_profiles'] LOOP
    raised := false;
    BEGIN
      PERFORM public.sync_register(n, ARRAY['id'], 'upsert', false, NULL);
    EXCEPTION WHEN OTHERS THEN
      IF sqlerrm LIKE '%is not a publishable table' THEN raised := true; ELSE RAISE; END IF;
    END;
    IF NOT raised THEN RAISE EXCEPTION '306 S11: sync_register accepted %', n; END IF;
    raised := false;
    BEGIN
      PERFORM public.sync_begin(n);
    EXCEPTION WHEN OTHERS THEN
      IF sqlerrm LIKE '%is not a publishable table' THEN raised := true; ELSE RAISE; END IF;
    END;
    IF NOT raised THEN RAISE EXCEPTION '306 S11: sync_begin accepted %', n; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.sync_targets WHERE table_name IN ('app_admins','admin_access_log','test_fixtures','fishing_sessions','user_profiles')) THEN
    RAISE EXCEPTION '306 S11: a refused table was registered';
  END IF;
  -- sync_probe is re-registered with the values it already has
  SELECT * INTO t FROM public.sync_targets WHERE table_name = 'sync_probe';
  IF NOT FOUND THEN RAISE EXCEPTION '306 S11: sync_probe is not registered'; END IF;
  PERFORM public.sync_register('sync_probe', t.key_columns, t.mode, t.allow_delete, t.scope);
END $$;