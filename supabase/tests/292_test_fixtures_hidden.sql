-- Run with a privileged database session via Lovable migration tooling.
-- 292 checks: read only (no test writes). Ran inside migration 0041; any failure rolled the whole change back.
DO $tests$
DECLARE
  ids text[] := ARRAY['CLAUDE-TEST-RV','CLAUDE-TEST-SW','LOVABLE-TEST-RV','LOVABLE-TEST-SW'];
  claude uuid := '04730c73-2460-49a0-bb02-81a15642ef73';
  lovable uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  sindri uuid := 'd7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1';
  owner uuid := '43928498-a5f6-486c-a6ad-3e0b958d505d';
  realu uuid := gen_random_uuid();
  seen text[]; st jsonb; n bigint; n_all bigint; real_test_beats bigint; refused boolean;
BEGIN
  IF has_table_privilege('anon','public.test_fixtures','SELECT')
     OR has_table_privilege('authenticated','public.test_fixtures','SELECT')
     OR has_table_privilege('anon','public.app_admins','SELECT')
     OR has_table_privilege('authenticated','public.app_admins','SELECT')
     OR has_function_privilege('anon','public.my_test_status()','EXECUTE')
     OR has_function_privilege('anon','public.is_admin()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.my_test_status()','EXECUTE')
     OR NOT has_function_privilege('anon','public.is_hidden_test_venue(text)','EXECUTE') THEN
    RAISE EXCEPTION '292: privileges';
  END IF;
  SELECT count(*) INTO n_all FROM venues_new;
  SELECT count(*) INTO real_test_beats FROM venues_new WHERE venue_id LIKE 'CS-TEST-%';

  -- signed out
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS NOT NULL THEN RAISE EXCEPTION '292: signed out sees %', seen; END IF;
  SELECT count(*) INTO n FROM venues_new;
  IF n <> n_all - 4 THEN RAISE EXCEPTION '292: signed out sees % venues, expected %', n, n_all - 4; END IF;
  SELECT count(*) INTO n FROM venues_new WHERE venue_id LIKE 'CS-TEST-%';
  IF n <> real_test_beats THEN RAISE EXCEPTION '292: real River Test beats hidden'; END IF;
  SELECT count(*) INTO n FROM venue_station_map WHERE venue_name IN ('Claude Test River','Lovable Test River');
  IF n <> 0 THEN RAISE EXCEPTION '292: signed out sees % test gauge links', n; END IF;
  SELECT count(*) INTO n FROM suggest_venues('Lovable Test River', 10) s WHERE s.venue_id = ANY(ids);
  IF n <> 0 THEN RAISE EXCEPTION '292: suggest_venues offers a test venue signed out'; END IF;
  refused := false;
  BEGIN PERFORM 1 FROM test_fixtures; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '292: signed out reads test_fixtures'; END IF;
  refused := false;
  BEGIN PERFORM my_test_status(); EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '292: signed out calls my_test_status'; END IF;
  RESET ROLE;

  -- a real user (not a fixture, not an admin)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', realu, 'role', 'authenticated', 'email', 'someone@example.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS NOT NULL THEN RAISE EXCEPTION '292: real user sees %', seen; END IF;
  IF NOT is_hidden_test_venue('CLAUDE-TEST-SW') OR is_hidden_test_venue('AW-GRAFHAM') THEN
    RAISE EXCEPTION '292: is_hidden_test_venue wrong for a real user'; END IF;
  st := my_test_status();
  IF st <> '{"is_test_login": false, "agent": null, "test_venue_ids": []}'::jsonb THEN
    RAISE EXCEPTION '292: real user status %', st; END IF;
  refused := false;
  BEGIN PERFORM 1 FROM test_fixtures; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '292: signed-in user reads test_fixtures'; END IF;
  refused := false;
  BEGIN PERFORM 1 FROM app_admins; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '292: signed-in user reads app_admins'; END IF;
  RESET ROLE;

  -- fishtest_ci (Claude)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', claude, 'role', 'authenticated', 'email', 'fishtest_ci@mailinator.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS DISTINCT FROM ARRAY['CLAUDE-TEST-RV','CLAUDE-TEST-SW'] THEN RAISE EXCEPTION '292: claude sees %', seen; END IF;
  st := my_test_status();
  IF st <> '{"is_test_login": true, "agent": "claude", "test_venue_ids": ["CLAUDE-TEST-RV","CLAUDE-TEST-SW"]}'::jsonb THEN
    RAISE EXCEPTION '292: claude status %', st; END IF;
  SELECT count(*) INTO n FROM venue_station_map WHERE venue_name IN ('Claude Test River','Lovable Test River');
  IF n <> 1 THEN RAISE EXCEPTION '292: claude sees % test gauge links, expected 1', n; END IF;
  RESET ROLE;

  -- the Lovable login
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', lovable, 'role', 'authenticated', 'email', 'lovable-test@itscatching.uk')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS DISTINCT FROM ARRAY['LOVABLE-TEST-RV','LOVABLE-TEST-SW'] THEN RAISE EXCEPTION '292: lovable sees %', seen; END IF;
  RESET ROLE;

  -- Sindri: a test login with no test venues yet sees none of the others'
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sindri, 'role', 'authenticated', 'email', 'sindri@fishpartner.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS NOT NULL THEN RAISE EXCEPTION '292: sindri sees %', seen; END IF;
  st := my_test_status();
  IF st <> '{"is_test_login": true, "agent": "sindri", "test_venue_ids": []}'::jsonb THEN
    RAISE EXCEPTION '292: sindri status %', st; END IF;
  RESET ROLE;

  -- the owner (admin by email, any letter case): all four
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner, 'role', 'authenticated', 'email', 'Nick.Dyne@gmail.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(venue_id ORDER BY venue_id) INTO seen FROM venues_new WHERE venue_id = ANY(ids);
  IF seen IS DISTINCT FROM ids THEN RAISE EXCEPTION '292: owner sees %', seen; END IF;
  st := my_test_status();
  IF st <> jsonb_build_object('is_test_login', false, 'agent', null, 'test_venue_ids', to_jsonb(ids)) THEN
    RAISE EXCEPTION '292: owner status %', st; END IF;
  SELECT count(*) INTO n FROM venue_station_map WHERE venue_name IN ('Claude Test River','Lovable Test River');
  IF n <> 2 THEN RAISE EXCEPTION '292: owner sees % test gauge links, expected 2', n; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
END
$tests$;