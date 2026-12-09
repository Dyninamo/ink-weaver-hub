-- 297: reject a requested venue with an exact undo; no unlisted venue id on rows other anglers read;
-- test-only provisional venues; a deleted account's requests stay as anonymous demand.

-- Task 1.1
ALTER TABLE public.venue_merge_log DROP CONSTRAINT venue_merge_log_action_check;
ALTER TABLE public.venue_merge_log ADD CONSTRAINT venue_merge_log_action_check
  CHECK (action IN ('merge','retire','reject','undo_reject'));

-- Puts one recorded row back. Generated columns are left to the table; a row that is already
-- there (same key) is left alone and reported by the caller as skipped.
CREATE FUNCTION public._venue_reinsert(p_tbl text, p_row jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cols text; v_n bigint;
BEGIN
  SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) INTO v_cols
    FROM pg_attribute a
   WHERE a.attrelid = format('public.%I', p_tbl)::regclass
     AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '';
  EXECUTE format('INSERT INTO public.%1$I (%2$s) OVERRIDING SYSTEM VALUE '
                 'SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1) ON CONFLICT DO NOTHING',
                 p_tbl, v_cols) USING p_row;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;
REVOKE ALL ON FUNCTION public._venue_reinsert(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._venue_reinsert(text, jsonb) TO service_role;

-- Task 1.2
CREATE FUNCTION public.reject_venue(p_venue text, p_reason text, p_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_venue   venues_new%ROWTYPE;
  r         record;
  v_notnull boolean;
  v_pk      text[];
  v_pkexpr  text;
  v_part    jsonb;
  v_nulled  jsonb := '[]'::jsonb;
  v_deleted jsonb := '[]'::jsonb;
  v_out     jsonb;
  v_log     bigint;
BEGIN
  IF p_reason IS NULL OR p_reason NOT IN ('not_a_fishery','do_not_list','out_of_scope') THEN
    RAISE EXCEPTION 'reject_venue: reason must be not_a_fishery, do_not_list or out_of_scope'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_venue FROM venues_new WHERE venue_id = p_venue FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reject_venue: % does not exist', p_venue USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_venue.lifecycle NOT IN ('provisional','rejected') THEN
    RAISE EXCEPTION 'reject_venue: % is %; a listed venue is merged or retired, never rejected', p_venue, v_venue.lifecycle
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  BEGIN
    FOR r IN SELECT * FROM venue_reference_columns() ORDER BY 1, 2 LOOP
      SELECT a.attnotnull INTO v_notnull FROM pg_attribute a
       WHERE a.attrelid = format('public.%I', r.tbl)::regclass AND a.attname = r.col;
      IF v_notnull THEN
        EXECUTE format(
          'WITH d AS (DELETE FROM public.%1$I t WHERE t.%2$I = $1 RETURNING to_jsonb(t) AS j) '
          'SELECT coalesce(jsonb_agg(jsonb_build_object(''table'', %1$L, ''column'', %2$L, ''row'', j)), ''[]''::jsonb) FROM d',
          r.tbl, r.col) INTO v_part USING p_venue;
        v_deleted := v_deleted || v_part;
      ELSE
        SELECT array_agg(a.attname::text ORDER BY k.ord) INTO v_pk
          FROM pg_index i
          CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
         WHERE i.indrelid = format('public.%I', r.tbl)::regclass AND i.indisprimary;
        IF v_pk IS NULL THEN
          RAISE EXCEPTION 'reject_venue: % has no primary key', r.tbl;
        END IF;
        SELECT string_agg(format('%L, to_jsonb(t.%I)', c, c), ', ') INTO v_pkexpr FROM unnest(v_pk) c;
        EXECUTE format(
          'WITH u AS (UPDATE public.%1$I t SET %2$I = NULL WHERE t.%2$I = $1 RETURNING jsonb_build_object(%3$s) AS pk) '
          'SELECT coalesce(jsonb_agg(jsonb_build_object(''table'', %1$L, ''column'', %2$L, ''pk'', pk)), ''[]''::jsonb) FROM u',
          r.tbl, r.col, v_pkexpr) INTO v_part USING p_venue;
        v_nulled := v_nulled || v_part;
      END IF;
    END LOOP;

    v_out := jsonb_build_object('action', 'reject', 'venue', p_venue, 'name', v_venue.name, 'reason', p_reason,
                                'dry_run', p_dry_run, 'lifecycle_before', v_venue.lifecycle,
                                'nulled', v_nulled, 'deleted', v_deleted);
    IF p_reason = 'not_a_fishery' THEN
      DELETE FROM venues_new WHERE venue_id = p_venue;   -- fails if anything still points at it
      v_out := v_out || jsonb_build_object('venue_row', to_jsonb(v_venue));
    ELSE
      UPDATE venues_new SET lifecycle = 'rejected' WHERE venue_id = p_venue;
    END IF;

    IF p_dry_run THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dry-run rollback';
    END IF;
    INSERT INTO venue_merge_log (action, from_venue_id, from_name, details)
    VALUES ('reject', p_venue, v_venue.name, v_out) RETURNING id INTO v_log;
    v_out := v_out || jsonb_build_object('log_id', v_log);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'dry-run rollback' THEN RAISE; END IF;
  END;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.reject_venue(text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_venue(text, text, boolean) TO service_role;

-- Task 1.3
CREATE FUNCTION public.undo_reject_venue(p_log_id bigint, p_dry_run boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_log      venue_merge_log%ROWTYPE;
  v_venue    text;
  v_now      text;
  e          jsonb;
  v_cond     text;
  v_n        bigint;
  v_restored_rows  integer := 0;
  v_restored_links integer := 0;
  v_venue_row_restored boolean := false;
  v_skipped  jsonb := '[]'::jsonb;
  v_out      jsonb;
  v_new      bigint;
BEGIN
  SELECT * INTO v_log FROM venue_merge_log WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND OR v_log.action <> 'reject' THEN
    RAISE EXCEPTION 'undo_reject_venue: log row % is not a reject', p_log_id USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM venue_merge_log WHERE action = 'undo_reject' AND details->>'undoes' = p_log_id::text) THEN
    RAISE EXCEPTION 'undo_reject_venue: log row % is already undone', p_log_id USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_venue := v_log.from_venue_id;

  BEGIN
    IF v_log.details ? 'venue_row' THEN
      v_venue_row_restored := _venue_reinsert('venues_new', v_log.details->'venue_row');
    END IF;
    SELECT lifecycle INTO v_now FROM venues_new WHERE venue_id = v_venue FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'undo_reject_venue: % no longer exists and was not recorded', v_venue;
    END IF;
    IF v_now NOT IN ('provisional','rejected') THEN
      RAISE EXCEPTION 'undo_reject_venue: % is now %', v_venue, v_now;
    END IF;
    UPDATE venues_new SET lifecycle = 'provisional' WHERE venue_id = v_venue;

    FOR e IN SELECT * FROM jsonb_array_elements(coalesce(v_log.details->'deleted', '[]'::jsonb)) LOOP
      IF _venue_reinsert(e->>'table', e->'row') THEN
        v_restored_rows := v_restored_rows + 1;
      ELSE
        v_skipped := v_skipped || jsonb_build_object('table', e->>'table', 'column', e->>'column',
                                                     'why', 'a row with the same key is already there');
      END IF;
    END LOOP;

    FOR e IN SELECT * FROM jsonb_array_elements(coalesce(v_log.details->'nulled', '[]'::jsonb)) LOOP
      SELECT string_agg(format('to_jsonb(t.%I) = $2->%L', k, k), ' AND ') INTO v_cond FROM jsonb_object_keys(e->'pk') k;
      EXECUTE format('UPDATE public.%1$I t SET %2$I = $1 WHERE t.%2$I IS NULL AND %3$s',
                     e->>'table', e->>'column', v_cond) USING v_venue, e->'pk';
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n > 0 THEN
        v_restored_links := v_restored_links + 1;
      ELSE
        v_skipped := v_skipped || jsonb_build_object('table', e->>'table', 'column', e->>'column', 'pk', e->'pk',
                                                     'why', 'row gone or filed elsewhere since');
      END IF;
    END LOOP;

    v_out := jsonb_build_object('action', 'undo_reject', 'undoes', p_log_id, 'venue', v_venue, 'dry_run', p_dry_run,
                                'venue_row_restored', v_venue_row_restored, 'rows_restored', v_restored_rows,
                                'links_restored', v_restored_links, 'skipped', v_skipped);
    IF p_dry_run THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'dry-run rollback';
    END IF;
    INSERT INTO venue_merge_log (action, from_venue_id, from_name, details)
    VALUES ('undo_reject', v_venue, v_log.from_name, v_out) RETURNING id INTO v_new;
    v_out := v_out || jsonb_build_object('log_id', v_new);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'dry-run rollback' THEN RAISE; END IF;
  END;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.undo_reject_venue(bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.undo_reject_venue(bigint, boolean) TO service_role;

-- Task 2: one chokepoint for the three tables other anglers read.
CREATE FUNCTION public.guard_unlisted_venue_id()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lifecycle text; v_notnull boolean;
BEGIN
  IF NEW.venue_id IS NULL THEN RETURN NEW; END IF;
  SELECT lifecycle INTO v_lifecycle FROM venues_new WHERE venue_id = NEW.venue_id;
  IF NOT FOUND OR v_lifecycle IN ('active','dormant') THEN RETURN NEW; END IF;
  SELECT a.attnotnull INTO v_notnull FROM pg_attribute a WHERE a.attrelid = TG_RELID AND a.attname = 'venue_id';
  IF v_notnull THEN
    RAISE NOTICE 'guard_unlisted_venue_id: % row skipped, venue is not listed', TG_TABLE_NAME;
    RETURN NULL;
  END IF;
  NEW.venue_id := NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_unlisted_venue_id() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_297_guard_unlisted_venue BEFORE INSERT OR UPDATE OF venue_id ON public.leaderboard_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_unlisted_venue_id();
CREATE TRIGGER trg_297_guard_unlisted_venue BEFORE INSERT OR UPDATE OF venue_id ON public.social_cards
  FOR EACH ROW EXECUTE FUNCTION public.guard_unlisted_venue_id();
CREATE TRIGGER trg_297_guard_unlisted_venue BEFORE INSERT OR UPDATE OF venue_id ON public.venue_daily_cards
  FOR EACH ROW EXECUTE FUNCTION public.guard_unlisted_venue_id();

-- Task 4: a provisional venue asked for only by test logins.
CREATE FUNCTION public.is_test_only_venue(p_venue_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM venue_requests r WHERE r.provisional_venue_id = p_venue_id)
     AND NOT EXISTS (
       SELECT 1 FROM venue_requests r
        WHERE r.provisional_venue_id = p_venue_id
          AND (r.user_id IS NULL
               OR NOT EXISTS (SELECT 1 FROM test_fixtures f WHERE f.kind = 'user' AND f.id = r.user_id::text)))
$$;
REVOKE ALL ON FUNCTION public.is_test_only_venue(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_test_only_venue(text) TO service_role;

-- The same rule for every provisional venue at once (request-venue makes one call).
CREATE FUNCTION public.test_only_venue_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.venue_id FROM venues_new v WHERE v.lifecycle = 'provisional' AND is_test_only_venue(v.venue_id)
$$;
REVOKE ALL ON FUNCTION public.test_only_venue_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.test_only_venue_ids() TO service_role;

-- Task 5: a deleted account's requests stay, with no user.
ALTER TABLE public.venue_requests DROP CONSTRAINT venue_requests_user_id_fkey;
ALTER TABLE public.venue_requests ADD CONSTRAINT venue_requests_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- 297 checks: reject_venue / undo_reject_venue put back exactly what they changed; unlisted venue ids
-- stay off shared rows; test-only venues; privileges. Test rows are removed.
DO $tests$
DECLARE
  lovable uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  prof uuid;
  res jsonb; und jsonb; ur text; refused boolean;
  sid uuid; before_s jsonb; after_s jsonb; before_f jsonb; after_f jsonb; before_v jsonb; after_v jsonb;
  cid uuid; log1 bigint; log2 bigint;
BEGIN
  IF has_function_privilege('anon','public.reject_venue(text, text, boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.reject_venue(text, text, boolean)','EXECUTE')
     OR has_function_privilege('anon','public.undo_reject_venue(bigint, boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.undo_reject_venue(bigint, boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.is_test_only_venue(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.test_only_venue_ids()','EXECUTE')
     OR has_function_privilege('authenticated','public._venue_reinsert(text, jsonb)','EXECUTE')
     OR has_function_privilege('anon','public.guard_unlisted_venue_id()','EXECUTE') THEN
    RAISE EXCEPTION '297: privileges';
  END IF;
  IF (SELECT confdeltype FROM pg_constraint WHERE conname = 'venue_requests_user_id_fkey') <> 'n' THEN
    RAISE EXCEPTION '297: user_id foreign key';
  END IF;

  res := create_provisional_venue_request(lovable, 'req_test297_1', 'Test297 Tarn', 'stillwater',
                                          64.1466, -21.9426, NULL, NULL, NULL, NULL, NULL, 'pwa');
  ur := res->>'venue_id';
  INSERT INTO fishing_sessions (user_id, venue_name, venue_id, session_date)
  VALUES (lovable, 'Test297 Tarn', ur, current_date) RETURNING id INTO sid;
  INSERT INTO user_venue_favourites (user_id, venue_id) VALUES (lovable, ur);
  SELECT to_jsonb(s) - 'updated_at' INTO before_s FROM fishing_sessions s WHERE id = sid;
  SELECT to_jsonb(f) INTO before_f FROM user_venue_favourites f WHERE venue_id = ur;
  SELECT to_jsonb(v) INTO before_v FROM venues_new v WHERE venue_id = ur;

  -- refusals
  refused := false;
  BEGIN PERFORM reject_venue(ur, 'because', false); EXCEPTION WHEN invalid_parameter_value THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '297: bad reason accepted'; END IF;
  refused := false;
  BEGIN PERFORM reject_venue('LOVABLE-TEST-SW', 'not_a_fishery', true); EXCEPTION WHEN invalid_parameter_value THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '297: a listed venue was rejected'; END IF;

  -- dry run: full report, nothing changed
  res := reject_venue(ur, 'not_a_fishery');
  IF (res->>'dry_run')::boolean IS NOT TRUE OR res ? 'log_id'
     OR jsonb_array_length(res->'nulled') <> 1 OR res->'nulled'->0->>'table' <> 'fishing_sessions'
     OR res->'nulled'->0->'pk'->>'id' <> sid::text
     OR jsonb_array_length(res->'deleted') <> 1 OR res->'deleted'->0->>'table' <> 'user_venue_favourites'
     OR res->'venue_row'->>'venue_id' <> ur THEN
    RAISE EXCEPTION '297: dry run report %', res;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur AND lifecycle = 'provisional')
     OR NOT EXISTS (SELECT 1 FROM fishing_sessions WHERE id = sid AND venue_id = ur)
     OR NOT EXISTS (SELECT 1 FROM user_venue_favourites WHERE venue_id = ur)
     OR EXISTS (SELECT 1 FROM venue_merge_log WHERE from_venue_id = ur) THEN
    RAISE EXCEPTION '297: dry run changed something';
  END IF;

  -- real run
  res := reject_venue(ur, 'not_a_fishery', false);
  log1 := (res->>'log_id')::bigint;
  IF EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur)
     OR EXISTS (SELECT 1 FROM user_venue_favourites WHERE venue_id = ur)
     OR NOT EXISTS (SELECT 1 FROM fishing_sessions WHERE id = sid AND venue_id IS NULL AND venue_name = 'Test297 Tarn')
     OR (SELECT count(*) FROM venue_merge_log WHERE from_venue_id = ur AND action = 'reject' AND id = log1) <> 1 THEN
    RAISE EXCEPTION '297: real run %', res;
  END IF;

  -- undo: dry run changes nothing, real run puts everything back exactly
  und := undo_reject_venue(log1);
  IF EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur) THEN RAISE EXCEPTION '297: undo dry run changed something'; END IF;
  und := undo_reject_venue(log1, false);
  SELECT to_jsonb(s) - 'updated_at' INTO after_s FROM fishing_sessions s WHERE id = sid;
  SELECT to_jsonb(f) INTO after_f FROM user_venue_favourites f WHERE venue_id = ur;
  SELECT to_jsonb(v) INTO after_v FROM venues_new v WHERE venue_id = ur;
  IF after_s IS DISTINCT FROM before_s OR after_f IS DISTINCT FROM before_f OR after_v IS DISTINCT FROM before_v
     OR (und->>'rows_restored')::int <> 1 OR (und->>'links_restored')::int <> 1
     OR jsonb_array_length(und->'skipped') <> 0 OR (und->>'venue_row_restored')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION '297: undo not exact % / % / % / %', und, after_s = before_s, after_f = before_f, after_v = before_v;
  END IF;
  refused := false;
  BEGIN PERFORM undo_reject_venue(log1, false); EXCEPTION WHEN invalid_parameter_value THEN refused := true; END;
  IF NOT refused THEN RAISE EXCEPTION '297: undone twice'; END IF;

  -- do_not_list keeps the venue as a hidden marker; a session re-filed since is left alone on undo
  res := reject_venue(ur, 'do_not_list', false);
  log2 := (res->>'log_id')::bigint;
  IF NOT EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur AND lifecycle = 'rejected') OR res ? 'venue_row' THEN
    RAISE EXCEPTION '297: do_not_list %', res;
  END IF;
  UPDATE fishing_sessions SET venue_id = 'LOVABLE-TEST-SW' WHERE id = sid;
  und := undo_reject_venue(log2, false);
  IF NOT EXISTS (SELECT 1 FROM venues_new WHERE venue_id = ur AND lifecycle = 'provisional')
     OR NOT EXISTS (SELECT 1 FROM fishing_sessions WHERE id = sid AND venue_id = 'LOVABLE-TEST-SW')
     OR NOT EXISTS (SELECT 1 FROM user_venue_favourites WHERE venue_id = ur)
     OR jsonb_array_length(und->'skipped') <> 1 OR (und->>'links_restored')::int <> 0 THEN
    RAISE EXCEPTION '297: undo after re-file %', und;
  END IF;

  -- Task 2: an unlisted id never lands on the three shared tables
  SELECT profile_id INTO prof FROM user_profiles WHERE id = lovable;
  INSERT INTO social_cards (profile_id, venue_name, session_date, venue_id)
  VALUES (prof, 'Test297 Tarn', current_date, ur) RETURNING card_id INTO cid;
  IF (SELECT venue_id FROM social_cards WHERE card_id = cid) IS NOT NULL THEN RAISE EXCEPTION '297: social card kept the id'; END IF;
  UPDATE social_cards SET venue_id = 'LOVABLE-TEST-SW' WHERE card_id = cid;
  IF (SELECT venue_id FROM social_cards WHERE card_id = cid) <> 'LOVABLE-TEST-SW' THEN RAISE EXCEPTION '297: listed id changed'; END IF;
  UPDATE social_cards SET venue_id = ur WHERE card_id = cid;
  IF (SELECT venue_id FROM social_cards WHERE card_id = cid) IS NOT NULL THEN RAISE EXCEPTION '297: social card update kept the id'; END IF;
  DELETE FROM social_cards WHERE card_id = cid;
  INSERT INTO venue_daily_cards (venue_id, card_date, narrative) VALUES (ur, DATE '2099-01-01', 'test297');
  IF EXISTS (SELECT 1 FROM venue_daily_cards WHERE narrative = 'test297') THEN RAISE EXCEPTION '297: daily card stored'; END IF;
  INSERT INTO venue_daily_cards (venue_id, card_date, narrative) VALUES ('LOVABLE-TEST-SW', DATE '2099-01-01', 'test297');
  IF NOT EXISTS (SELECT 1 FROM venue_daily_cards WHERE narrative = 'test297' AND venue_id = 'LOVABLE-TEST-SW') THEN RAISE EXCEPTION '297: listed daily card refused'; END IF;
  DELETE FROM venue_daily_cards WHERE narrative = 'test297';

  -- Task 4
  IF NOT is_test_only_venue(ur) OR is_test_only_venue('LOVABLE-TEST-SW')
     OR NOT EXISTS (SELECT 1 FROM test_only_venue_ids() t WHERE t = ur) THEN
    RAISE EXCEPTION '297: test-only venue';
  END IF;
  -- a request with no user (master's, or a deleted account) makes it a real one
  INSERT INTO venue_requests (request_id, source, queried_name, full_query, status, provisional_venue_id)
  VALUES ('req_test297_m', 'master', 'Test297 Tarn', 'Test297 Tarn', 'provisional', ur);
  IF is_test_only_venue(ur) THEN RAISE EXCEPTION '297: venue with a real requester called test-only'; END IF;

  DELETE FROM user_venue_favourites WHERE venue_id = ur;
  DELETE FROM fishing_sessions WHERE id = sid;
  DELETE FROM diary_tombstones WHERE id = sid;
  DELETE FROM venue_requests WHERE request_id LIKE 'req_test297_%';
  DELETE FROM venues_new WHERE venue_id = ur;
  DELETE FROM venue_merge_log WHERE from_venue_id = ur;
  IF EXISTS (SELECT 1 FROM venues_new WHERE venue_id LIKE 'UR-%' AND name LIKE 'Test297%')
     OR EXISTS (SELECT 1 FROM venue_requests WHERE request_id LIKE 'req_test297_%') THEN
    RAISE EXCEPTION '297: test rows left';
  END IF;
END $tests$;