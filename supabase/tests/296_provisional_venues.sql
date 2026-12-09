-- 296 checks: provisional venues are seen only by their requesters; caps hold on the service path;
-- master's update path. Run inside a privileged migration; test rows are removed at the end.
DO $tests$
DECLARE
  lovable uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  claude uuid := '04730c73-2460-49a0-bb02-81a15642ef73';
  res jsonb; ur text; n bigint; refused boolean; i int;
BEGIN
  IF has_table_privilege('anon','public.venue_aliases','SELECT')
     OR has_table_privilege('authenticated','public.venue_aliases','SELECT')
     OR has_function_privilege('authenticated','public.create_provisional_venue_request(uuid, text, text, text, double precision, double precision, text, integer, text, text, text, text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_update_venue_requests(jsonb, jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.admin_update_venue_requests(jsonb, jsonb)','EXECUTE') THEN
    RAISE EXCEPTION '296: privileges';
  END IF;
  IF (SELECT count(*) FROM venues_new WHERE lifecycle <> 'active') <> 0 THEN RAISE EXCEPTION '296: lifecycle default'; END IF;

  res := create_provisional_venue_request(lovable, 'req_test296_1', '  Test296 Tarn ', 'stillwater',
                                          64.1466, -21.9426, NULL, NULL, NULL, NULL, 'n', 'pwa');
  ur := res->>'venue_id';
  IF ur !~ '^UR-[0-9a-f]{8}$' THEN RAISE EXCEPTION '296: id %', ur; END IF;
  IF NOT EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur AND lifecycle = 'provisional' AND name = 'Test296 Tarn'
                   AND source = 'user_request' AND source_id = lovable::text AND region_id = 6 AND water_type_id = 1
                   AND search_text = 'test296 tarn')
     OR NOT EXISTS (SELECT 1 FROM venue_requests WHERE request_id = 'req_test296_1' AND status = 'provisional'
                      AND provisional_venue_id = ur AND user_id = lovable AND user_notes = 'n') THEN
    RAISE EXCEPTION '296: created rows';
  END IF;
  INSERT INTO venue_stats (venue_id) VALUES (ur);

  -- the requester sees it
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lovable, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id = ur;
  IF n <> 1 THEN RAISE EXCEPTION '296: requester cannot see'; END IF;
  SELECT count(*) INTO n FROM venue_stats WHERE venue_id = ur;
  IF n <> 1 THEN RAISE EXCEPTION '296: requester cannot see stats'; END IF;
  SELECT count(*) INTO n FROM suggest_venues('Test296 Tarn', 5) s WHERE s.venue_id = ur;
  IF n <> 1 THEN RAISE EXCEPTION '296: requester not suggested'; END IF;
  SELECT count(*) INTO n FROM venues_new;
  IF n < 600 THEN RAISE EXCEPTION '296: listed venues missing (%)', n; END IF;
  -- a user cannot hand themselves a provisional venue
  refused := false;
  BEGIN INSERT INTO venue_requests (request_id, user_id, source, queried_name, full_query, provisional_venue_id)
        VALUES ('req_test296_x', lovable, 'pwa', 'x', 'x', ur);
  EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '296: user set provisional_venue_id'; END IF;
  RESET ROLE;

  -- another angler does not
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', claude, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id = ur;
  IF n <> 0 THEN RAISE EXCEPTION '296: another angler sees it'; END IF;
  SELECT count(*) INTO n FROM venue_stats WHERE venue_id = ur;
  IF n <> 0 THEN RAISE EXCEPTION '296: another angler sees stats'; END IF;
  SELECT count(*) INTO n FROM suggest_venues('Test296 Tarn', 5) s WHERE s.venue_id = ur;
  IF n <> 0 THEN RAISE EXCEPTION '296: suggested to another angler'; END IF;
  RESET ROLE;

  -- nor a visitor
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id = ur;
  IF n <> 0 THEN RAISE EXCEPTION '296: a visitor sees it'; END IF;
  SELECT count(*) INTO n FROM venues_new;
  IF n < 600 THEN RAISE EXCEPTION '296: visitor lost listed venues (%)', n; END IF;
  RESET ROLE;

  -- the second angler joins; now they see it
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO venue_requests (request_id, user_id, source, queried_name, full_query, status, provisional_venue_id)
  VALUES ('req_test296_join', claude, 'pwa', 'Test296 Tarn', 'Test296 Tarn', 'provisional', ur);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', claude, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id = ur;
  IF n <> 1 THEN RAISE EXCEPTION '296: joined angler cannot see'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- rejected: nobody but admins
  UPDATE venues_new SET lifecycle = 'rejected' WHERE venue_id = ur;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lovable, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id = ur;
  IF n <> 0 THEN RAISE EXCEPTION '296: rejected venue seen'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);

  -- master's path
  res := admin_update_venue_requests(
    '[{"request_id":"req_test296_1","demand_users":2},{"request_id":"req_test296_nope","status":"approved"}]'::jsonb,
    '[{"request_id":"req_test296_m","source":"passport","queried_name":"Test296 Passport Name"}]'::jsonb);
  IF (res->>'updated')::int <> 1 OR res->'unknown_request_ids' <> '["req_test296_nope"]'::jsonb
     OR (res->>'inserted')::int <> 1
     OR NOT EXISTS (SELECT 1 FROM venue_requests WHERE request_id = 'req_test296_1' AND demand_users = 2 AND status = 'provisional')
     OR NOT EXISTS (SELECT 1 FROM venue_requests WHERE request_id = 'req_test296_m' AND user_id IS NULL
                      AND status = 'pending' AND full_query = 'Test296 Passport Name') THEN
    RAISE EXCEPTION '296: admin update %', res;
  END IF;
  refused := false;
  BEGIN PERFORM admin_update_venue_requests(NULL, '[{"request_id":"req_test296_u","source":"pwa","queried_name":"x"}]'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '296: a pwa row was inserted by master path'; END IF;

  -- the caps hold on the service path: requests 2..5 pass, the sixth is refused and leaves no venue
  FOR i IN 2..5 LOOP
    PERFORM create_provisional_venue_request(lovable, 'req_test296_' || i, 'Test296 Tarn ' || i, 'river',
                                             64.2, -21.9, NULL, NULL, NULL, NULL, NULL, 'phone');
  END LOOP;
  refused := false;
  BEGIN PERFORM create_provisional_venue_request(lovable, 'req_test296_6', 'Test296 Tarn 6', 'river',
                                                 64.2, -21.9, NULL, NULL, NULL, NULL, NULL, 'pwa');
  EXCEPTION WHEN check_violation THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '296: sixth request allowed'; END IF;
  IF EXISTS (SELECT 1 FROM venues_new WHERE name = 'Test296 Tarn 6') THEN RAISE EXCEPTION '296: venue left behind'; END IF;

  DELETE FROM venue_stats WHERE venue_id = ur;
  DELETE FROM venue_requests WHERE request_id LIKE 'req_test296_%';
  DELETE FROM venues_new WHERE venue_id LIKE 'UR-%' AND source = 'user_request' AND source_id = lovable::text AND name LIKE 'Test296 Tarn%';
  IF EXISTS (SELECT 1 FROM venues_new WHERE venue_id LIKE 'UR-%') OR EXISTS (SELECT 1 FROM venue_requests WHERE request_id LIKE 'req_test296_%') THEN
    RAISE EXCEPTION '296: test rows left';
  END IF;
END $tests$;
