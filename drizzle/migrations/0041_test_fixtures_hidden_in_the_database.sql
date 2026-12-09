-- 292: test venues hidden by the database, not the screens; an admin sees them all.

-- Task 1: one admin list, readable by SQL -----------------------------------------------------
CREATE TABLE public.app_admins (
  email text PRIMARY KEY CHECK (email = lower(email))
);
REVOKE ALL ON public.app_admins FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.app_admins TO service_role;
ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.app_admins IS '292: the one list of admin emails (lower case). Read by is_admin() and by _shared/admin_auth.ts with the service role. No anon/authenticated access.';
INSERT INTO public.app_admins (email) VALUES ('nick.dyne@gmail.com');

CREATE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM app_admins a WHERE a.email = lower(auth.jwt() ->> 'email'));
$$;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- Task 2: who may see a test venue --------------------------------------------------------------
-- 292: true when the caller may NOT see this venue (it is a test venue that is not theirs).
CREATE OR REPLACE FUNCTION public.is_hidden_test_venue(v text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'venue' AND f.id = v)
     AND NOT public.is_admin()
     AND NOT EXISTS (
       SELECT 1 FROM test_fixtures fv JOIN test_fixtures fu
         ON fu.kind = 'user' AND fu.id = auth.uid()::text AND fu.agent = fv.agent
        WHERE fv.kind = 'venue' AND fv.id = v);
$$;
REVOKE EXECUTE ON FUNCTION public.is_hidden_test_venue(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_hidden_test_venue(text) TO anon, authenticated, service_role;

-- 292: the same answer for tables keyed by venue name (venue_station_map). A policy cannot look the
-- name up in venues_new itself: the caller's own read of venues_new already leaves hidden venues out.
CREATE FUNCTION public.is_hidden_test_venue_name(n text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM test_fixtures f JOIN venues_new v ON v.venue_id = f.id
     WHERE f.kind = 'venue' AND v.name = n AND public.is_hidden_test_venue(f.id));
$$;
REVOKE EXECUTE ON FUNCTION public.is_hidden_test_venue_name(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_hidden_test_venue_name(text) TO anon, authenticated, service_role;

-- Task 3: venues_new (and the one other table holding test-venue rows) filter themselves -------
DROP POLICY "Public read venues_new" ON public.venues_new;
CREATE POLICY "Read venues_new, test venues only to their own" ON public.venues_new
  FOR SELECT TO anon, authenticated USING (NOT public.is_hidden_test_venue(venue_id));

DROP POLICY "Public read venue_station_map" ON public.venue_station_map;
CREATE POLICY "Read venue_station_map, test venues only to their own" ON public.venue_station_map
  FOR SELECT TO anon, authenticated USING (NOT public.is_hidden_test_venue_name(venue_name));

-- suggest_venues is SECURITY DEFINER and callable signed out, so it must apply the rule itself.
CREATE OR REPLACE FUNCTION public.suggest_venues(q text, lim integer DEFAULT 5)
 RETURNS TABLE(venue_id text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT v.venue_id, v.name
  FROM public.venues_new v
  WHERE q IS NOT NULL AND length(btrim(q)) >= 3
    AND similarity(v.name, q) > 0.25
    AND NOT public.is_hidden_test_venue(v.venue_id)
  ORDER BY similarity(v.name, q) DESC
  LIMIT LEAST(COALESCE(lim, 5), 10);
$function$;

-- Task 4: test_fixtures closed -------------------------------------------------------------------
DROP POLICY "authenticated read test_fixtures" ON public.test_fixtures;
REVOKE ALL ON public.test_fixtures FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_test_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT f.agent FROM test_fixtures f WHERE f.kind = 'user' AND f.id = auth.uid()::text LIMIT 1)
  SELECT jsonb_build_object(
    'is_test_login', EXISTS (SELECT 1 FROM me),
    'agent', (SELECT agent FROM me),
    'test_venue_ids', COALESCE((
      SELECT jsonb_agg(f.id ORDER BY f.id) FROM test_fixtures f
       WHERE f.kind = 'venue' AND NOT public.is_hidden_test_venue(f.id)), '[]'::jsonb));
$$;
REVOKE EXECUTE ON FUNCTION public.my_test_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_test_status() TO authenticated, service_role;

-- Checks (read only). Any failure raises, so the whole migration is rolled back. ------------------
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