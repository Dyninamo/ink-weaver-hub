-- 295 checks (supabase/tests/295_venue_requests.sql). Test rows are removed at the end; a failure rolls everything back.
DO $tests$
DECLARE
  lovable uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  claude uuid := '04730c73-2460-49a0-bb02-81a15642ef73';
  n bigint; refused boolean; i int;
BEGIN
  IF has_table_privilege('anon','public.venue_requests','SELECT')
     OR has_table_privilege('anon','public.venue_requests','INSERT')
     OR has_table_privilege('authenticated','public.venue_requests','UPDATE')
     OR has_table_privilege('authenticated','public.venue_requests','DELETE')
     OR has_table_privilege('authenticated','public.venues_new','INSERT')
     OR has_table_privilege('authenticated','public.venues_new','UPDATE')
     OR has_table_privilege('authenticated','public.venues_new','DELETE')
     OR has_table_privilege('anon','public.venues_new','INSERT')
     OR NOT has_table_privilege('anon','public.venues_new','SELECT')
     OR NOT has_table_privilege('authenticated','public.venues_new','SELECT') THEN
    RAISE EXCEPTION '295: privileges';
  END IF;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lovable, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- the phone's shape, sent twice
  FOR i IN 1..2 LOOP
    INSERT INTO venue_requests (request_id, user_id, queried_name, extracted_name, water_type, water_type_id, county, full_query, status)
    VALUES ('req_test295_1', lovable, 'Test Pool', 'Test Pool', 'stillwater', 1, 'Rutland', 'test pool rutland', 'pending')
    ON CONFLICT DO NOTHING;
  END LOOP;
  SELECT count(*) INTO n FROM venue_requests WHERE request_id = 'req_test295_1' AND source = 'phone';
  IF n <> 1 THEN RAISE EXCEPTION '295: resend made % rows', n; END IF;

  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, queried_name, full_query) VALUES ('req_test295_x', claude, 'x', 'x');
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: filed in another name'; END IF;

  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, queried_name, full_query, status) VALUES ('req_test295_x', lovable, 'x', 'x', 'approved');
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: filed as approved'; END IF;

  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, queried_name, full_query, source) VALUES ('req_test295_x', lovable, 'x', 'x', 'master');
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: filed as master'; END IF;

  refused := false;
  BEGIN UPDATE venue_requests SET status = 'approved' WHERE request_id = 'req_test295_1';
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: user updated a request'; END IF;

  refused := false;
  BEGIN DELETE FROM venue_requests WHERE request_id = 'req_test295_1';
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: user deleted a request'; END IF;

  -- five in 24 hours, the sixth refused, a resend still accepted
  FOR i IN 2..5 LOOP
    INSERT INTO venue_requests (request_id, user_id, source, queried_name, full_query)
    VALUES ('req_test295_' || i, lovable, 'pwa', 'Test ' || i, 'Test ' || i);
  END LOOP;
  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, queried_name, full_query) VALUES ('req_test295_6', lovable, 'six', 'six');
  EXCEPTION WHEN check_violation THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: sixth request in 24 hours accepted'; END IF;
  INSERT INTO venue_requests (request_id, user_id, queried_name, full_query) VALUES ('req_test295_1', lovable, 'Test Pool', 'x')
  ON CONFLICT DO NOTHING;

  -- the venue directory
  refused := false;
  BEGIN INSERT INTO venues_new (venue_id, name) VALUES ('USR-test295', 'x');
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: user inserted a venue'; END IF;
  refused := false;
  BEGIN UPDATE venues_new SET name = name WHERE venue_id = 'AW-GRAFHAM';
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: user updated a venue'; END IF;
  RESET ROLE;

  -- another signed-in user sees none of them
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', claude, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM venue_requests;
  IF n <> 0 THEN RAISE EXCEPTION '295: another user reads % requests', n; END IF;
  RESET ROLE;

  -- signed out
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  refused := false;
  BEGIN PERFORM 1 FROM venue_requests; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: signed out reads requests'; END IF;
  RESET ROLE;

  -- the service role is not capped; 20 pending stops the user even when they are old
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
  FOR i IN 6..20 LOOP
    INSERT INTO venue_requests (request_id, user_id, source, queried_name, full_query)
    VALUES ('req_test295_' || i, lovable, 'master', 'Test ' || i, 'Test ' || i);
  END LOOP;
  UPDATE venue_requests SET created_at = now() - interval '3 days' WHERE request_id LIKE 'req_test295_%';
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lovable, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, queried_name, full_query) VALUES ('req_test295_21', lovable, 'x', 'x');
  EXCEPTION WHEN check_violation THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '295: 21st pending request accepted'; END IF;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM venue_requests WHERE request_id LIKE 'req_test295_%';
  SELECT count(*) INTO n FROM venue_requests;
  IF n <> 0 THEN RAISE EXCEPTION '295: % test rows left', n; END IF;
END $tests$;
