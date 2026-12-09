-- 295: one intake table for venue requests; venues_new closed to user writes.
CREATE TABLE public.venue_requests (
  request_id      text PRIMARY KEY CHECK (length(request_id) BETWEEN 4 AND 80),
  -- user_profiles.id is the auth user id and is removed with the account, so requests go with it.
  user_id         uuid REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  source          text NOT NULL DEFAULT 'phone' CHECK (source IN ('phone','pwa','master')),
  queried_name    text NOT NULL CHECK (length(queried_name) BETWEEN 1 AND 200),
  extracted_name  text CHECK (length(extracted_name) <= 200),
  water_type      text CHECK (length(water_type) <= 40),
  water_type_id   integer,
  county          text CHECK (length(county) <= 100),
  full_query      text NOT NULL CHECK (length(full_query) <= 2000),
  latitude        double precision CHECK (latitude  BETWEEN -90  AND 90),
  longitude       double precision CHECK (longitude BETWEEN -180 AND 180),
  website_url     text CHECK (length(website_url)  <= 500),
  facebook_url    text CHECK (length(facebook_url) <= 500),
  user_notes      text CHECK (length(user_notes)   <= 2000),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','provisional','aliased','merged',
                                    'rejected','approved','snoozed')),
  venue_id        text,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz
);
CREATE INDEX venue_requests_user_idx    ON public.venue_requests (user_id, created_at);
CREATE INDEX venue_requests_status_idx  ON public.venue_requests (status, created_at);

-- This database still hands new public tables to anon/authenticated by default: take that back first.
REVOKE ALL ON public.venue_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.venue_requests TO authenticated;
GRANT ALL ON public.venue_requests TO service_role;

ALTER TABLE public.venue_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users file their own pending venue request"
  ON public.venue_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending' AND venue_id IS NULL
              AND notes IS NULL AND processed_at IS NULL AND source IN ('phone','pwa'));

CREATE POLICY "Users read their own venue requests, admins read all"
  ON public.venue_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- Caps (VENUE_REQUEST_SPEC §5). Runs as the caller, who can read their own rows.
CREATE FUNCTION public.venue_requests_enforce_caps() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' OR NEW.user_id IS NULL THEN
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
       WHERE user_id = NEW.user_id AND status = 'pending') >= 20 THEN
    RAISE EXCEPTION 'venue request limit reached: 20 requests pending'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER venue_requests_caps BEFORE INSERT ON public.venue_requests
  FOR EACH ROW EXECUTE FUNCTION public.venue_requests_enforce_caps();

-- Task 4: users never write the venue directory (the only policy on it is the SELECT one).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.venues_new FROM anon, authenticated;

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