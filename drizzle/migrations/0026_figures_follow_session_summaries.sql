-- 278: one copy of the angler/venue figure maths, in SQL, so a trigger on session_summaries can keep
-- the figures in step with every path that writes or deletes a summary (edge functions, the PWA's
-- direct session delete, the purge, a migration). The arithmetic mirrors the TypeScript it replaces:
-- Math.round(x) is floor(x + 0.5) in float8.

CREATE OR REPLACE FUNCTION public._js_round(x double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE AS $$ SELECT floor(x + 0.5) $$;
REVOKE EXECUTE ON FUNCTION public._js_round(double precision) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._js_round(double precision) TO service_role;

CREATE OR REPLACE FUNCTION public.recompute_angler_venue_stats(p_user uuid, p_venue text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  n integer; fish integer; hours double precision; last_d date;
  cr double precision; fph double precision; tech jsonb;
  mean double precision; ga double precision; d integer;
BEGIN
  IF p_user IS NULL OR p_venue IS NULL THEN
    RETURN jsonb_build_object('action', 'skipped');
  END IF;
  -- 271: a fixture user or a fixture venue gets no angler figures; nothing is written or removed.
  IF EXISTS (SELECT 1 FROM test_fixtures f
              WHERE (f.kind = 'user' AND f.id = p_user::text) OR (f.kind = 'venue' AND f.id = p_venue)) THEN
    RETURN jsonb_build_object('action', 'test_fixture');
  END IF;

  SELECT count(*)::int,
         coalesce(sum(coalesce(s.total_fish, 0)), 0)::int,
         coalesce(sum(coalesce(s.session_hours, 0)), 0)::double precision,
         max(s.session_date)
    INTO n, fish, hours, last_d
    FROM session_summaries s
   WHERE s.user_id = p_user AND s.venue_id = p_venue;

  -- 278: no sessions left at this venue -> no figures.
  IF n = 0 THEN
    DELETE FROM angler_venue_stats WHERE user_id = p_user AND venue_id = p_venue;
    GET DIAGNOSTICS d = ROW_COUNT;
    RETURN jsonb_build_object('action', 'deleted', 'rows', d, 'total_sessions', 0);
  END IF;

  cr  := _js_round((fish::double precision / n) * 100) / 100;
  fph := CASE WHEN hours > 0 THEN _js_round((fish / hours) * 100) / 100 ELSE 0 END;

  WITH t AS (
    SELECT coalesce(nullif(tq->>'technique', ''), 'Unknown') AS k,
           coalesce((tq->>'minutes')::double precision, 0) AS m,
           coalesce((tq->>'catches')::double precision, 0) AS c,
           s.session_date
      FROM session_summaries s
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s.weather_periods) = 'array' THEN s.weather_periods ELSE '[]'::jsonb END) p
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(p->'techniques') = 'array' THEN p->'techniques' ELSE '[]'::jsonb END) tq
     WHERE s.user_id = p_user AND s.venue_id = p_venue
  ), g AS (
    SELECT k, sum(m) AS m, sum(c) AS c, count(DISTINCT session_date) AS sessions FROM t GROUP BY k
  ), tot AS (
    SELECT coalesce(sum(m), 0) AS tm, coalesce(sum(c), 0) AS tc FROM g
  ), pct AS (
    SELECT g.k, g.sessions,
           CASE WHEN tot.tm > 0 THEN g.m / tot.tm ELSE 0 END AS eff,
           CASE WHEN tot.tc > 0 THEN g.c / tot.tc ELSE 0 END AS cat
      FROM g, tot
  )
  SELECT coalesce(jsonb_object_agg(k, jsonb_build_object(
           'effort_pct', _js_round(eff * 100) / 100,
           'catch_pct', _js_round(cat * 100) / 100,
           'effectiveness', CASE WHEN eff > 0 THEN _js_round((cat / eff) * 100) / 100 ELSE 0 END,
           'sessions', sessions)), '{}'::jsonb)
    INTO tech FROM pct;

  INSERT INTO angler_venue_stats AS a
    (user_id, venue_id, total_sessions, total_fish, total_hours, catch_rate, fish_per_hour,
     technique_stats, last_session_date, updated_at)
  VALUES
    (p_user, p_venue, n, fish, (_js_round(hours * 10) / 10)::numeric, cr::numeric, fph::numeric,
     tech, last_d, now())
  ON CONFLICT (user_id, venue_id) DO UPDATE SET
    total_sessions = excluded.total_sessions, total_fish = excluded.total_fish,
    total_hours = excluded.total_hours, catch_rate = excluded.catch_rate,
    fish_per_hour = excluded.fish_per_hour, technique_stats = excluded.technique_stats,
    last_session_date = excluded.last_session_date, updated_at = excluded.updated_at;

  -- general_ability against the venue mean, when there is one (otherwise left as it was).
  SELECT v.mean_catch_rate::double precision INTO mean FROM venue_stats v WHERE v.venue_id = p_venue;
  IF mean IS NOT NULL AND mean > 0 THEN
    ga := _js_round((cr / mean) * 100) / 100;
    UPDATE angler_venue_stats SET general_ability = ga::numeric WHERE user_id = p_user AND venue_id = p_venue;
  END IF;

  RETURN jsonb_build_object('action', 'upserted', 'total_sessions', n, 'total_fish', fish,
                            'catch_rate', cr, 'fish_per_hour', fph, 'general_ability', ga,
                            'technique_stats', tech);
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.recompute_angler_venue_stats(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_angler_venue_stats(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.recompute_venue_stats(p_venue text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  n integer; anglers integer; d1 date; d2 date; rng text;
  mean double precision; mean_fph double precision; d integer;
BEGIN
  IF p_venue IS NULL THEN
    RETURN jsonb_build_object('action', 'skipped');
  END IF;
  -- 271: a fixture venue has no figures, and fixture users' sessions count at no venue.
  IF EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'venue' AND f.id = p_venue) THEN
    RETURN jsonb_build_object('action', 'test_fixture');
  END IF;

  -- 275: a summary with no owner is never counted as an angler (count(DISTINCT) skips NULL).
  SELECT count(*)::int, count(DISTINCT s.user_id)::int, min(s.session_date), max(s.session_date)
    INTO n, anglers, d1, d2
    FROM session_summaries s
   WHERE s.venue_id = p_venue
     AND NOT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'user' AND f.id = s.user_id::text);

  -- 278: no diary sessions left -> no figures. Nothing writes the report columns today
  -- (total_sessions, total_reports, report_date_range); if a row ever holds them, keep the row and
  -- clear only the diary columns.
  IF n = 0 THEN
    DELETE FROM venue_stats
     WHERE venue_id = p_venue
       AND coalesce(total_sessions, 0) = 0 AND coalesce(total_reports, 0) = 0 AND report_date_range IS NULL;
    GET DIAGNOSTICS d = ROW_COUNT;
    IF d = 0 THEN
      UPDATE venue_stats
         SET total_diary_sessions = 0, total_anglers = 0, mean_catch_rate = NULL,
             mean_fish_per_hour = NULL, diary_date_range = NULL, updated_at = now()
       WHERE venue_id = p_venue;
      GET DIAGNOSTICS d = ROW_COUNT;
      RETURN jsonb_build_object('action', CASE WHEN d > 0 THEN 'zeroed' ELSE 'none' END, 'total_diary_sessions', 0);
    END IF;
    RETURN jsonb_build_object('action', 'deleted', 'rows', d, 'total_diary_sessions', 0);
  END IF;

  rng := d1::text || ' to ' || d2::text;

  -- Means over qualified anglers (3 or more sessions here), fixture users left out.
  SELECT _js_round(avg(a.catch_rate::double precision) * 100) / 100
    INTO mean FROM angler_venue_stats a
   WHERE a.venue_id = p_venue AND a.total_sessions >= 3 AND a.catch_rate IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'user' AND f.id = a.user_id::text);
  SELECT _js_round(avg(a.fish_per_hour::double precision) * 100) / 100
    INTO mean_fph FROM angler_venue_stats a
   WHERE a.venue_id = p_venue AND a.total_sessions >= 3 AND a.fish_per_hour IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'user' AND f.id = a.user_id::text);

  INSERT INTO venue_stats AS v
    (venue_id, total_diary_sessions, total_anglers, mean_catch_rate, mean_fish_per_hour, diary_date_range, updated_at)
  VALUES (p_venue, n, anglers, mean::numeric, mean_fph::numeric, rng, now())
  ON CONFLICT (venue_id) DO UPDATE SET
    total_diary_sessions = excluded.total_diary_sessions, total_anglers = excluded.total_anglers,
    mean_catch_rate = excluded.mean_catch_rate, mean_fish_per_hour = excluded.mean_fish_per_hour,
    diary_date_range = excluded.diary_date_range, updated_at = excluded.updated_at;

  IF mean IS NOT NULL AND mean > 0 THEN
    UPDATE angler_venue_stats a
       SET general_ability = (_js_round((a.catch_rate::double precision / mean) * 100) / 100)::numeric
     WHERE a.venue_id = p_venue AND a.catch_rate IS NOT NULL;
  END IF;

  RETURN jsonb_build_object('action', 'upserted', 'total_diary_sessions', n, 'total_anglers', anglers,
                            'mean_catch_rate', mean, 'mean_fish_per_hour', mean_fph, 'diary_date_range', rng);
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.recompute_venue_stats(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_venue_stats(text) TO service_role;

-- Statement-level: one pass per write, for the venue a summary left and the venue it joined.
-- A failure here never blocks the diary write that caused it; it is logged as a warning.
CREATE OR REPLACE FUNCTION public.session_summaries_refresh_figures()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE pairs jsonb; r record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT jsonb_agg(DISTINCT jsonb_build_object('u', user_id, 'v', venue_id)) INTO pairs
      FROM new_rows WHERE venue_id IS NOT NULL;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT jsonb_agg(DISTINCT jsonb_build_object('u', user_id, 'v', venue_id)) INTO pairs
      FROM old_rows WHERE venue_id IS NOT NULL;
  ELSE
    SELECT jsonb_agg(DISTINCT jsonb_build_object('u', user_id, 'v', venue_id)) INTO pairs
      FROM (SELECT user_id, venue_id FROM old_rows UNION SELECT user_id, venue_id FROM new_rows) x
     WHERE venue_id IS NOT NULL;
  END IF;
  IF pairs IS NULL THEN RETURN NULL; END IF;

  BEGIN
    -- 271: a test session (fixture user or fixture venue) touches no shared figure.
    FOR r IN
      SELECT DISTINCT (p->>'u')::uuid AS u, p->>'v' AS v
        FROM jsonb_array_elements(pairs) p
       WHERE p->>'u' IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM test_fixtures f
                          WHERE (f.kind = 'user' AND f.id = p->>'u') OR (f.kind = 'venue' AND f.id = p->>'v'))
    LOOP
      PERFORM recompute_angler_venue_stats(r.u, r.v);
    END LOOP;
    FOR r IN
      SELECT DISTINCT p->>'v' AS v
        FROM jsonb_array_elements(pairs) p
       WHERE NOT EXISTS (SELECT 1 FROM test_fixtures f
                          WHERE (f.kind = 'user' AND f.id = p->>'u') OR (f.kind = 'venue' AND f.id = p->>'v'))
    LOOP
      PERFORM recompute_venue_stats(r.v);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '278: figures not refreshed after % on session_summaries: %', TG_OP, SQLERRM;
  END;
  RETURN NULL;
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.session_summaries_refresh_figures() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_278_summaries_figures_ins ON public.session_summaries;
DROP TRIGGER IF EXISTS trg_278_summaries_figures_upd ON public.session_summaries;
DROP TRIGGER IF EXISTS trg_278_summaries_figures_del ON public.session_summaries;
CREATE TRIGGER trg_278_summaries_figures_ins AFTER INSERT ON public.session_summaries
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.session_summaries_refresh_figures();
CREATE TRIGGER trg_278_summaries_figures_upd AFTER UPDATE ON public.session_summaries
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.session_summaries_refresh_figures();
CREATE TRIGGER trg_278_summaries_figures_del AFTER DELETE ON public.session_summaries
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.session_summaries_refresh_figures();