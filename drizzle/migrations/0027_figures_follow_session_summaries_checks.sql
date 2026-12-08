-- Run with a privileged database session via Lovable migration tooling.
-- 278 regression suite: a private SQLSTATE rolls back every test write.
DO $tests$
DECLARE
  ux uuid := gen_random_uuid();                              -- a made-up angler (no account behind it)
  fx uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';        -- the Lovable test login (fixture user)
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid();
  s4 uuid := gen_random_uuid(); s5 uuid := gen_random_uuid();
  wp jsonb := '[{"techniques":[{"technique":"Nymph","minutes":90,"catches":2},{"technique":"","minutes":30,"catches":0}]},
                {"techniques":[{"technique":"Dry","minutes":120,"catches":1}]}]';
  a record; v record; res jsonb; diff text; na bigint; nv bigint;
BEGIN
  IF has_function_privilege('anon','public.recompute_angler_venue_stats(uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.recompute_angler_venue_stats(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.recompute_venue_stats(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.recompute_venue_stats(text)','EXECUTE')
     OR has_function_privilege('anon','public.session_summaries_refresh_figures()','EXECUTE')
     OR has_function_privilege('authenticated','public.session_summaries_refresh_figures()','EXECUTE')
     OR NOT has_function_privilege('service_role','public.recompute_angler_venue_stats(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.recompute_venue_stats(text)','EXECUTE') THEN
    RAISE EXCEPTION '278: function privileges';
  END IF;

  BEGIN
    -- 1. The SQL maths gives exactly the figures already stored (they were written by the old code).
    --    Venue rows with no summary behind them (five old rows from February 2026) are not
    --    recomputed here: the 278 rule would remove them, and that is the owner's decision.
    CREATE TEMP TABLE _t278_a ON COMMIT DROP AS
      SELECT user_id, venue_id, to_jsonb(x) - 'updated_at' AS j FROM angler_venue_stats x;
    CREATE TEMP TABLE _t278_v ON COMMIT DROP AS
      SELECT venue_id, to_jsonb(x) - 'updated_at' AS j FROM venue_stats x
       WHERE EXISTS (SELECT 1 FROM session_summaries s WHERE s.venue_id = x.venue_id);
    SELECT count(*) INTO na FROM angler_venue_stats;
    SELECT count(*) INTO nv FROM venue_stats;
    FOR a IN SELECT user_id, venue_id FROM _t278_a LOOP
      PERFORM recompute_angler_venue_stats(a.user_id, a.venue_id);
    END LOOP;
    FOR v IN SELECT venue_id FROM _t278_v LOOP
      PERFORM recompute_venue_stats(v.venue_id);
    END LOOP;
    SELECT string_agg(format('%s/%s was %s now %s', o.user_id, o.venue_id, o.j, to_jsonb(x) - 'updated_at'), E'\n')
      INTO diff
      FROM _t278_a o LEFT JOIN angler_venue_stats x ON x.user_id = o.user_id AND x.venue_id = o.venue_id
     WHERE x.id IS NULL OR (to_jsonb(x) - 'updated_at') <> o.j;
    IF diff IS NOT NULL THEN RAISE EXCEPTION '278: angler figures differ: %', diff; END IF;
    SELECT string_agg(format('%s was %s now %s', o.venue_id, o.j, to_jsonb(x) - 'updated_at'), E'\n')
      INTO diff
      FROM _t278_v o LEFT JOIN venue_stats x ON x.venue_id = o.venue_id
     WHERE x.venue_id IS NULL OR (to_jsonb(x) - 'updated_at') <> o.j;
    IF diff IS NOT NULL THEN RAISE EXCEPTION '278: venue figures differ: %', diff; END IF;
    IF (SELECT count(*) FROM angler_venue_stats) <> na OR (SELECT count(*) FROM venue_stats) <> nv THEN
      RAISE EXCEPTION '278: row counts changed by a recompute of real figures';
    END IF;

    -- throwaway sessions (no owner, so no tombstones) at made-up venues
    INSERT INTO fishing_sessions (id, venue_name, session_date, source) VALUES
      (s1, 'ZZ 278 A', '2026-12-01', 'passport'), (s2, 'ZZ 278 A', '2026-12-02', 'passport'),
      (s3, 'ZZ 278 A', '2026-12-03', 'passport'), (s4, 'ZZ 278 A', '2026-12-04', 'passport'),
      (s5, 'ZZ 278 A', '2026-12-05', 'passport');

    -- 2. a new summary creates the figures (the trigger, no explicit call)
    INSERT INTO session_summaries (session_id, user_id, venue_id, session_date, session_hours, total_fish, weather_periods)
    VALUES (s1, ux, 'ZZ-278-A', '2026-12-01', 4, 3, wp);
    SELECT * INTO a FROM angler_venue_stats WHERE user_id = ux AND venue_id = 'ZZ-278-A';
    IF NOT FOUND OR a.total_sessions <> 1 OR a.total_fish <> 3 OR a.total_hours <> 4 OR a.catch_rate <> 3
       OR a.fish_per_hour <> 0.75 OR a.last_session_date <> '2026-12-01' OR a.general_ability IS NOT NULL
       OR a.technique_stats <> '{"Nymph":{"effort_pct":0.38,"catch_pct":0.67,"effectiveness":1.78,"sessions":1},
                                 "Unknown":{"effort_pct":0.13,"catch_pct":0,"effectiveness":0,"sessions":1},
                                 "Dry":{"effort_pct":0.5,"catch_pct":0.33,"effectiveness":0.67,"sessions":1}}'::jsonb THEN
      RAISE EXCEPTION '278: angler figures after insert: %', to_jsonb(a);
    END IF;
    SELECT * INTO v FROM venue_stats WHERE venue_id = 'ZZ-278-A';
    IF NOT FOUND OR v.total_diary_sessions <> 1 OR v.total_anglers <> 1 OR v.mean_catch_rate IS NOT NULL
       OR v.diary_date_range <> '2026-12-01 to 2026-12-01' THEN
      RAISE EXCEPTION '278: venue figures after insert: %', to_jsonb(v);
    END IF;

    -- 3. Task 1: the summary moves A -> B; A's figures go, B's appear
    UPDATE session_summaries SET venue_id = 'ZZ-278-B' WHERE session_id = s1;
    IF EXISTS (SELECT 1 FROM angler_venue_stats WHERE venue_id = 'ZZ-278-A')
       OR EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-A') THEN
      RAISE EXCEPTION '278: the venue a session left kept its figures';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM angler_venue_stats WHERE user_id = ux AND venue_id = 'ZZ-278-B' AND total_sessions = 1)
       OR NOT EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-B' AND total_diary_sessions = 1) THEN
      RAISE EXCEPTION '278: the venue a session joined has no figures';
    END IF;

    -- 4. Task 1 step 2: the summary is deleted (session went Home / no venue); B's figures go
    DELETE FROM session_summaries WHERE session_id = s1;
    IF EXISTS (SELECT 1 FROM angler_venue_stats WHERE venue_id = 'ZZ-278-B')
       OR EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-B') THEN
      RAISE EXCEPTION '278: figures left after the only summary was deleted';
    END IF;

    -- 5. three sessions qualify the angler: venue mean and general_ability
    INSERT INTO session_summaries (session_id, user_id, venue_id, session_date, session_hours, total_fish, weather_periods) VALUES
      (s1, ux, 'ZZ-278-A', '2026-12-01', 4, 3, wp), (s2, ux, 'ZZ-278-A', '2026-12-02', 2.5, 0, '[]'),
      (s3, ux, 'ZZ-278-A', '2026-12-03', 3, 1, '[]');
    SELECT * INTO a FROM angler_venue_stats WHERE user_id = ux AND venue_id = 'ZZ-278-A';
    SELECT * INTO v FROM venue_stats WHERE venue_id = 'ZZ-278-A';
    IF a.total_sessions <> 3 OR a.total_fish <> 4 OR a.total_hours <> 9.5 OR a.catch_rate <> 1.33 OR a.fish_per_hour <> 0.42
       OR a.general_ability <> 1 OR v.total_diary_sessions <> 3 OR v.total_anglers <> 1 OR v.mean_catch_rate <> 1.33
       OR v.mean_fish_per_hour <> 0.42 OR v.diary_date_range <> '2026-12-01 to 2026-12-03' THEN
      RAISE EXCEPTION '278: three-session figures: % / %', to_jsonb(a), to_jsonb(v);
    END IF;

    -- 6. Task 3: deleting a session takes its summary (cascade) and its share of the figures
    DELETE FROM fishing_sessions WHERE id = s1;
    IF EXISTS (SELECT 1 FROM session_summaries WHERE session_id = s1) THEN RAISE EXCEPTION '278: summary survived its session'; END IF;
    SELECT * INTO a FROM angler_venue_stats WHERE user_id = ux AND venue_id = 'ZZ-278-A';
    SELECT * INTO v FROM venue_stats WHERE venue_id = 'ZZ-278-A';
    IF a.total_sessions <> 2 OR a.total_fish <> 1 OR a.catch_rate <> 0.5 OR a.technique_stats <> '{}'::jsonb
       OR v.total_diary_sessions <> 2 OR v.mean_catch_rate IS NOT NULL OR v.diary_date_range <> '2026-12-02 to 2026-12-03' THEN
      RAISE EXCEPTION '278: figures after one session delete: % / %', to_jsonb(a), to_jsonb(v);
    END IF;
    DELETE FROM fishing_sessions WHERE id IN (s2, s3);
    IF EXISTS (SELECT 1 FROM angler_venue_stats WHERE venue_id = 'ZZ-278-A')
       OR EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-A') THEN
      RAISE EXCEPTION '278: figures left after the last session was deleted';
    END IF;

    -- 7. Task 2: a venue row that holds report figures is kept, with its diary columns cleared
    INSERT INTO venue_stats (venue_id, total_reports, report_date_range) VALUES ('ZZ-278-C', 5, '2020 to 2021');
    INSERT INTO session_summaries (session_id, user_id, venue_id, session_date, session_hours, total_fish)
    VALUES (s4, ux, 'ZZ-278-C', '2026-12-04', 2, 1);
    IF NOT EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-C' AND total_diary_sessions = 1 AND total_reports = 5) THEN
      RAISE EXCEPTION '278: venue with report figures not updated'; END IF;
    DELETE FROM fishing_sessions WHERE id = s4;
    IF NOT EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-C' AND total_diary_sessions = 0 AND total_anglers = 0
                     AND diary_date_range IS NULL AND total_reports = 5 AND report_date_range = '2020 to 2021')
       OR EXISTS (SELECT 1 FROM angler_venue_stats WHERE venue_id = 'ZZ-278-C') THEN
      RAISE EXCEPTION '278: venue with report figures not kept and cleared'; END IF;

    -- 8. 271: a fixture user or a fixture venue never gets figures, from the trigger or a direct call
    INSERT INTO session_summaries (session_id, user_id, venue_id, session_date, session_hours, total_fish)
    VALUES (s5, fx, 'ZZ-278-A', '2026-12-05', 2, 1);
    IF EXISTS (SELECT 1 FROM angler_venue_stats WHERE user_id = fx) OR EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'ZZ-278-A') THEN
      RAISE EXCEPTION '278: a fixture user got figures'; END IF;
    res := recompute_venue_stats('ZZ-278-A');   -- direct call: the fixture user's summary is not counted
    IF res->>'action' <> 'none' THEN RAISE EXCEPTION '278: venue counted a fixture user: %', res; END IF;
    UPDATE session_summaries SET user_id = ux, venue_id = 'LOVABLE-TEST-SW' WHERE session_id = s5;
    IF EXISTS (SELECT 1 FROM angler_venue_stats WHERE user_id = ux) OR EXISTS (SELECT 1 FROM venue_stats WHERE venue_id = 'LOVABLE-TEST-SW') THEN
      RAISE EXCEPTION '278: a fixture venue got figures'; END IF;
    IF recompute_angler_venue_stats(ux, 'LOVABLE-TEST-SW')->>'action' <> 'test_fixture'
       OR recompute_venue_stats('LOVABLE-TEST-SW')->>'action' <> 'test_fixture'
       OR recompute_angler_venue_stats(fx, 'ZZ-278-A')->>'action' <> 'test_fixture' THEN
      RAISE EXCEPTION '278: fixture calls not refused'; END IF;

    RAISE EXCEPTION USING ERRCODE = 'Z0278', MESSAGE = 'rollback successful 278 regression writes';
  EXCEPTION WHEN SQLSTATE 'Z0278' THEN
    RAISE NOTICE '278 figures regression tests passed; all test writes rolled back';
  END;
END $tests$;