-- 296 Task 1.1: venue lifecycle
ALTER TABLE public.venues_new
  ADD COLUMN lifecycle text NOT NULL DEFAULT 'active'
  CONSTRAINT venues_new_lifecycle_check CHECK (lifecycle IN ('provisional','active','dormant','rejected','merged'));
CREATE INDEX venues_new_lifecycle_idx ON public.venues_new (lifecycle) WHERE lifecycle <> 'active';

-- 296 Task 1.2: the full request shape
ALTER TABLE public.venue_requests
  ADD COLUMN provisional_venue_id text,
  ADD COLUMN decision text CONSTRAINT venue_requests_decision_check
      CHECK (decision IS NULL OR decision IN ('approve','merge','reject','snooze')),
  ADD COLUMN decision_reason text,
  ADD COLUMN decided_by text,
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decision_applied_at timestamptz,
  ADD COLUMN merge_target_venue_id text,
  ADD COLUMN snooze_until date,
  ADD COLUMN demand_users integer NOT NULL DEFAULT 0,
  ADD COLUMN demand_sessions integer NOT NULL DEFAULT 0,
  ADD COLUMN pulled_at timestamptz;

ALTER TABLE public.venue_requests DROP CONSTRAINT venue_requests_source_check;
ALTER TABLE public.venue_requests ADD CONSTRAINT venue_requests_source_check
  CHECK (source IN ('phone','pwa','master','passport'));

CREATE INDEX venue_requests_provisional_idx
  ON public.venue_requests (provisional_venue_id, user_id) WHERE provisional_venue_id IS NOT NULL;

DROP POLICY "Users file their own pending venue request" ON public.venue_requests;
CREATE POLICY "Users file their own pending venue request"
  ON public.venue_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending' AND venue_id IS NULL
              AND notes IS NULL AND processed_at IS NULL AND source IN ('phone','pwa')
              AND provisional_venue_id IS NULL AND decision IS NULL AND decision_reason IS NULL
              AND decided_by IS NULL AND decided_at IS NULL AND decision_applied_at IS NULL
              AND merge_target_venue_id IS NULL AND snooze_until IS NULL
              AND demand_users = 0 AND demand_sessions = 0 AND pulled_at IS NULL);

-- 296 Task 1.3: the caps hold for every angler's request, whoever writes the row (request-venue uses
-- the service role). Rows with no user, and master's / passport rows, stay uncapped.
CREATE OR REPLACE FUNCTION public.venue_requests_enforce_caps() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS NULL OR NEW.source NOT IN ('phone','pwa') THEN
    RETURN NEW;
  END IF;
  -- A resend of a request already filed is left to ON CONFLICT DO NOTHING.
  IF EXISTS (SELECT 1 FROM public.venue_requests WHERE request_id = NEW.request_id) THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.venue_requests
       WHERE user_id = NEW.user_id AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'venue request limit reached: 5 requests in 24 hours'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM public.venue_requests
       WHERE user_id = NEW.user_id AND status IN ('pending','provisional')) >= 20 THEN
    RAISE EXCEPTION 'venue request limit reached: 20 requests pending'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 296 Task 1.4: aliases, published by master, read only by request-venue
CREATE TABLE public.venue_aliases (
  alias_norm   text NOT NULL,
  alias_raw    text NOT NULL,
  venue_id     text NOT NULL,
  source       text NOT NULL,
  match_method text,
  status       text NOT NULL DEFAULT 'confirmed',
  confidence   real,
  created_at   text NOT NULL,
  confirmed_by text,
  PRIMARY KEY (alias_norm, venue_id)
);
CREATE INDEX venue_aliases_venue_idx ON public.venue_aliases (venue_id);
REVOKE ALL ON public.venue_aliases FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.venue_aliases TO service_role;
ALTER TABLE public.venue_aliases ENABLE ROW LEVEL SECURITY;

-- 296 Task 2: who can see a venue
CREATE FUNCTION public.can_see_venue(p_venue_id text, p_lifecycle text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT public.is_hidden_test_venue(p_venue_id)
     AND (p_lifecycle IN ('active','dormant')
          OR (p_lifecycle = 'provisional' AND auth.uid() IS NOT NULL AND EXISTS (
                SELECT 1 FROM venue_requests r
                 WHERE r.provisional_venue_id = p_venue_id AND r.user_id = auth.uid()))
          OR public.is_admin());
$$;
REVOKE EXECUTE ON FUNCTION public.can_see_venue(text, text) FROM PUBLIC, anon, authenticated;
-- Called by the venues_new read policy, which serves visitors and signed-in users.
GRANT EXECUTE ON FUNCTION public.can_see_venue(text, text) TO anon, authenticated, service_role;

-- For tables that carry only a venue_id: false when that venue exists and the caller may not see it.
CREATE FUNCTION public.can_see_venue_id(p_venue_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM venues_new v
     WHERE v.venue_id = p_venue_id AND NOT public.can_see_venue(v.venue_id, v.lifecycle));
$$;
REVOKE EXECUTE ON FUNCTION public.can_see_venue_id(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_see_venue_id(text) TO anon, authenticated, service_role;

DROP POLICY "Read venues_new, test venues only to their own" ON public.venues_new;
CREATE POLICY "Read venues_new: listed, own provisional, admins; test venues to their own"
  ON public.venues_new FOR SELECT TO anon, authenticated
  USING (public.can_see_venue(venue_id, lifecycle));

DROP POLICY "Anyone can view venue stats" ON public.venue_stats;
CREATE POLICY "Venue stats of venues the reader can see"
  ON public.venue_stats FOR SELECT TO public
  USING (public.can_see_venue_id(venue_id));

CREATE OR REPLACE FUNCTION public.suggest_venues(q text, lim integer DEFAULT 5)
 RETURNS TABLE(venue_id text, name text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT v.venue_id, v.name
  FROM public.venues_new v
  WHERE q IS NOT NULL AND length(btrim(q)) >= 3
    AND similarity(v.name, q) > 0.25
    AND public.can_see_venue(v.venue_id, v.lifecycle)
  ORDER BY similarity(v.name, q) DESC
  LIMIT LEAST(COALESCE(lim, 5), 10);
$function$;

-- 296 Task 3.5: a provisional venue and its request, in one transaction. Service role only.
CREATE FUNCTION public.create_provisional_venue_request(
  p_user uuid, p_request_id text, p_name text, p_water_type text,
  p_latitude double precision, p_longitude double precision,
  p_county text, p_region_id integer, p_website_url text, p_facebook_url text,
  p_notes text, p_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id text;
  v_name text := btrim(coalesce(p_name, ''));
  v_region integer;
  v_region_name text;
  v_wt integer;
BEGIN
  IF p_user IS NULL OR v_name = '' OR p_request_id IS NULL
     OR p_water_type IS NULL OR p_water_type NOT IN ('stillwater','river')
     OR p_latitude IS NULL OR p_longitude IS NULL
     OR p_source IS NULL OR p_source NOT IN ('phone','pwa') THEN
    RAISE EXCEPTION 'create_provisional_venue_request: bad input' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_wt := CASE p_water_type WHEN 'stillwater' THEN 1 ELSE 3 END;
  SELECT region_id, region_name INTO v_region, v_region_name FROM regions WHERE region_id = p_region_id;
  IF v_region IS NULL THEN v_region := 6; v_region_name := NULL; END IF;  -- what the old PWA form used

  LOOP
    v_id := 'UR-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM venues_new WHERE venue_id = v_id);
  END LOOP;

  INSERT INTO venues_new (venue_id, name, full_name, level, water_type_id, region_id, county,
                          latitude, longitude, search_text, lifecycle, source, source_id,
                          is_searchable, is_active, has_reports, has_passport, has_diary, session_count)
  VALUES (v_id, v_name, v_name, p_water_type, v_wt, v_region, p_county,
          p_latitude, p_longitude, lower(concat_ws(' ', v_name, p_county, v_region_name)),
          'provisional', 'user_request', p_user::text, true, true, false, false, false, 0);

  INSERT INTO venue_requests (request_id, user_id, source, queried_name, extracted_name, water_type,
                              water_type_id, county, full_query, latitude, longitude, website_url,
                              facebook_url, user_notes, status, provisional_venue_id)
  VALUES (p_request_id, p_user, p_source, v_name, v_name, p_water_type, v_wt, p_county,
          concat_ws(' ', v_name, p_county, v_region_name), p_latitude, p_longitude, p_website_url,
          p_facebook_url, p_notes, 'provisional', v_id);

  RETURN jsonb_build_object('venue_id', v_id, 'request_id', p_request_id);
END $$;
REVOKE EXECUTE ON FUNCTION public.create_provisional_venue_request(uuid, text, text, text, double precision, double precision, text, integer, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_provisional_venue_request(uuid, text, text, text, double precision, double precision, text, integer, text, text, text, text) TO service_role;

-- 296 Task 6.2: master's updates and inserts, one transaction per call. Service role only;
-- admin-update-venue-requests checks the field names before calling.
CREATE FUNCTION public.admin_update_venue_requests(p_rows jsonb, p_insert jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r jsonb; n integer;
  v_updated integer := 0; v_inserted integer := 0;
  v_unknown jsonb := '[]'::jsonb; v_existing jsonb := '[]'::jsonb;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) LOOP
    UPDATE venue_requests SET
      status               = CASE WHEN r ? 'status' THEN r->>'status' ELSE status END,
      venue_id             = CASE WHEN r ? 'venue_id' THEN r->>'venue_id' ELSE venue_id END,
      provisional_venue_id = CASE WHEN r ? 'provisional_venue_id' THEN r->>'provisional_venue_id' ELSE provisional_venue_id END,
      demand_users         = CASE WHEN r ? 'demand_users' THEN (r->>'demand_users')::integer ELSE demand_users END,
      demand_sessions      = CASE WHEN r ? 'demand_sessions' THEN (r->>'demand_sessions')::integer ELSE demand_sessions END,
      decision_applied_at  = CASE WHEN r ? 'decision_applied_at' THEN (r->>'decision_applied_at')::timestamptz ELSE decision_applied_at END,
      processed_at         = CASE WHEN r ? 'processed_at' THEN (r->>'processed_at')::timestamptz ELSE processed_at END,
      pulled_at            = CASE WHEN r ? 'pulled_at' THEN (r->>'pulled_at')::timestamptz ELSE pulled_at END,
      notes                = CASE WHEN r ? 'notes' THEN r->>'notes' ELSE notes END
    WHERE request_id = r->>'request_id';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN v_unknown := v_unknown || to_jsonb(r->>'request_id'); ELSE v_updated := v_updated + 1; END IF;
  END LOOP;

  FOR r IN SELECT jsonb_strip_nulls(value) FROM jsonb_array_elements(coalesce(p_insert, '[]'::jsonb)) LOOP
    IF r ? 'user_id' OR coalesce(r->>'source', '') NOT IN ('master','passport') THEN
      RAISE EXCEPTION 'admin_update_venue_requests: inserts are master or passport rows with no user'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    INSERT INTO venue_requests
    SELECT (jsonb_populate_record(NULL::venue_requests,
              jsonb_build_object('status', 'pending', 'created_at', now(), 'demand_users', 0,
                                 'demand_sessions', 0, 'full_query', r->>'queried_name') || r)).*
    ON CONFLICT (request_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN v_existing := v_existing || to_jsonb(r->>'request_id'); ELSE v_inserted := v_inserted + 1; END IF;
  END LOOP;

  RETURN jsonb_build_object('updated', v_updated, 'unknown_request_ids', v_unknown,
                            'inserted', v_inserted, 'already_present', v_existing);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_update_venue_requests(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_venue_requests(jsonb, jsonb) TO service_role;

-- 296 checks (supabase/tests/296_provisional_venues.sql). Test rows are removed at the end; a failure rolls everything back.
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