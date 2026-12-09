# 299 — definitions as they are in the database (2026-12-09)

## Views (all four in `public`; there are no materialised views)

### view diary_as_reports
```sql
 SELECT s.venue_name AS venue,
    s.session_date AS date,
    EXTRACT(week FROM s.session_date)::integer AS week_num,
    EXTRACT(year FROM s.session_date)::integer AS year,
    count(e.id) FILTER (WHERE e.event_type = 'catch'::text) AS rod_average,
    array_agg(DISTINCT e.style) FILTER (WHERE e.event_type = 'catch'::text AND e.style IS NOT NULL) AS methods,
    array_agg(DISTINCT e.fly_pattern) FILTER (WHERE e.event_type = 'catch'::text AND e.fly_pattern IS NOT NULL) AS flies,
    array_agg(DISTINCT e.spot) FILTER (WHERE (e.event_type = ANY (ARRAY['catch'::text, 'blank'::text])) AND e.spot IS NOT NULL) AS best_spots,
    s.notes AS summary,
    s.notes AS content,
    s.weather_temp AS t_mean_week,
    s.weather_wind_speed AS wind_speed_mean_week,
    NULL::real AS precip_total_mm_week,
    s.weather_pressure AS pressure_mean_week,
    NULL::real AS humidity_mean_week,
    s.user_id
   FROM fishing_sessions s
     LEFT JOIN session_events e ON e.session_id = s.id
  WHERE s.is_active = false
  GROUP BY s.id, s.venue_name, s.session_date, s.notes, s.weather_temp, s.weather_wind_speed, s.weather_pressure, s.user_id
 HAVING count(e.id) FILTER (WHERE e.event_type = 'catch'::text) > 0;
```

### view model_inputs_ready
```sql
 SELECT venue,
    date,
    year,
    rod_average,
    methods,
    flies,
    best_spots,
    t_mean_week,
    wind_speed_mean_week,
    precip_total_mm_week,
    pressure_mean_week,
    humidity_mean_week,
    water_temp_week
   FROM reports_enriched re
  WHERE rod_average IS NOT NULL;
```

### view public_profiles
```sql
 SELECT profile_id,
    display_name,
    avatar_url
   FROM user_profiles;
```

### view report_weather_summary
```sql
 SELECT re.venue,
    re.date,
    re.year,
    re.rod_average,
    re.methods,
    re.flies,
    re.best_spots,
    re.summary,
    re.t_mean_week,
    re.wind_speed_mean_week,
    re.wind_dir_deg_week,
    re.precip_total_mm_week,
    re.pressure_mean_week,
    re.humidity_mean_week,
    re.water_temp_week,
    wd.t_avg_day,
    wd.precip_mm,
    wd.wind_speed_mps AS wind_speed_ms,
    wd.wind_dir_deg
   FROM reports_enriched re
     LEFT JOIN weather_daily wd ON re.venue = wd.location AND re.date = wd.date;
```


## Functions

```sql
CREATE OR REPLACE FUNCTION public.clear_table(target_table text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF target_table NOT IN (
    'stillwater_venue_profiles', 'stillwater_seasonal_baselines',
    'stillwater_fly_recommendations', 'stillwater_fly_rankings',
    'stillwater_condition_modifiers', 'stillwater_advice_confidence',
    'river_section_profiles', 'river_seasonal_baselines',
    'river_fly_recommendations', 'river_recommendation_lookup',
    'river_regional_defaults', 'river_seasonal_flies',
    'river_condition_modifiers', 'river_species_composition',
    'river_advice_confidence',
    'reports_raw', 'harvested_events', 'venues', 'counties',
    'wt_advice_profiles', 'wt_monthly_fly_advice',
    'wt_monthly_method_advice', 'wt_condition_advice',
    'wt_seasonal_overview', 'wt_where_to_fish',
    'wt_narrative_advice', 'wt_advice_confidence',
    'report_venue_profiles', 'report_seasonal_fly_rankings',
    'report_method_rankings', 'report_condition_fly_rankings',
    'report_advice_confidence',
    'pattern_weather_effects', 'pattern_fly_conditions',
    'pattern_hatch_weather', 'pattern_discovery_meta',
    'report_sources', 'source_venue_map',
    'session_venue_map', 'venue_spots'
  ) THEN
    RAISE EXCEPTION 'Table % not in allow-list', target_table;
  END IF;
  EXECUTE format('DELETE FROM %I WHERE true', target_table);
END;
$function$

CREATE OR REPLACE FUNCTION public.get_recent_venue_reports(p_venue text)
 RETURNS TABLE(report_date text, raw_text_segment text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT h.report_date, h.raw_text_segment
  FROM public.harvested_events h
  WHERE auth.uid() IS NOT NULL
    AND p_venue IS NOT NULL
    AND h.venue_name = p_venue
  ORDER BY h.report_date DESC
  LIMIT 3
$function$

CREATE OR REPLACE FUNCTION public.reject_future_report_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.date > CURRENT_DATE + INTERVAL '1 day' THEN
    RAISE EXCEPTION 'reports_enriched.date % is in the future', NEW.date;
  END IF;
  RETURN NEW;
END;
$function$


```
