-- 297 checks: reject_venue / undo_reject_venue put back exactly what they changed; unlisted venue ids
-- stay off shared rows; test-only venues; privileges. Run inside a privileged migration; test rows are removed.
DO $tests$
DECLARE
  lovable uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  owner_id uuid; prof uuid;
  res jsonb; und jsonb; ur text; ur2 text; n bigint; refused boolean;
  sid uuid; sid2 uuid; favid text; before_s jsonb; after_s jsonb; before_f jsonb; after_f jsonb; before_v jsonb; after_v jsonb;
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
  INSERT INTO venue_requests (request_id, source, queried_name, status, provisional_venue_id)
  VALUES ('req_test297_m', 'master', 'Test297 Tarn', 'provisional', ur);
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
