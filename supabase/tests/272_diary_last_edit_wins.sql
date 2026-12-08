-- Run with a privileged database session via Lovable migration tooling.
-- 272 regression suite: a private SQLSTATE rolls back every test write.
DO $tests$
DECLARE
  u uuid := '04730c73-2460-49a0-bb02-81a15642ef73'; -- fishtest_ci
  s uuid := gen_random_uuid(); e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  res jsonb; ts timestamptz; ts2 timestamptz; n integer;
  sess jsonb; ev jsonb;
BEGIN
  IF has_table_privilege('anon','public.diary_tombstones','SELECT')
     OR NOT has_table_privilege('authenticated','public.diary_tombstones','SELECT')
     OR has_table_privilege('authenticated','public.diary_tombstones','INSERT')
     OR has_table_privilege('authenticated','public.diary_tombstones','UPDATE')
     OR has_table_privilege('authenticated','public.diary_tombstones','DELETE') THEN
    RAISE EXCEPTION '272: diary_tombstones privileges';
  END IF;
  IF has_function_privilege('anon','public.diary_upload_events(jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.diary_upload_events(jsonb)','EXECUTE')
     OR has_function_privilege('anon','public.diary_upload_sessions(jsonb,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.diary_upload_sessions(jsonb,uuid)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.diary_upload_events(jsonb)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.diary_upload_sessions(jsonb,uuid)','EXECUTE') THEN
    RAISE EXCEPTION '272: upload function privileges';
  END IF;
  BEGIN
    PERFORM set_config('request.jwt.claims', '', true);
    sess := jsonb_build_object('id', s, 'user_id', u, 'venue_name', 'Tour Test Water', 'venue_id', 'TEST-TOUR',
                               'session_date', '2026-12-08', 'is_active', false, 'notes', 'phone0');
    ev := jsonb_build_object('id', e1, 'session_id', s, 'event_type', 'catch', 'sort_order', 1,
                             'species', 'Rainbow Trout', 'weight_lb', 2, 'notes', 'phone0');

    -- no row, no tombstone -> insert; a system write never stamps edited_at
    res := diary_upload_sessions(jsonb_build_array(sess), u);
    IF (res->>'written')::int <> 1 THEN RAISE EXCEPTION '272: session insert: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev));
    IF (res->>'written')::int <> 1 THEN RAISE EXCEPTION '272: event insert: %', res; END IF;
    IF EXISTS (SELECT 1 FROM fishing_sessions WHERE id = s AND edited_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM session_events WHERE id = e1 AND edited_at IS NOT NULL) THEN
      RAISE EXCEPTION '272: upload stamped edited_at';
    END IF;

    -- Verify 4: stored edited_at NULL is still overwritten by an upload without edited_at
    res := diary_upload_events(jsonb_build_array(ev || '{"notes":"phone1"}'));
    IF (res->>'written')::int <> 1 OR NOT EXISTS (SELECT 1 FROM session_events WHERE id = e1 AND notes = 'phone1') THEN
      RAISE EXCEPTION '272: NULL edited_at overwrite: %', res; END IF;
    -- write only what was sent: a row with fewer keys leaves the others alone
    res := diary_upload_events(jsonb_build_array(jsonb_build_object('id', e1, 'session_id', s, 'event_type', 'catch', 'sort_order', 1, 'weight_oz', 4)));
    IF NOT EXISTS (SELECT 1 FROM session_events WHERE id = e1 AND notes = 'phone1' AND weight_oz = 4 AND weight_lb = 2) THEN
      RAISE EXCEPTION '272: partial keys: %', res; END IF;

    -- Verify 2: a signed-in user's direct write stamps; a system write does not
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
    UPDATE session_events SET notes = 'pwa' WHERE id = e1;
    PERFORM set_config('request.jwt.claims', '', true);
    SELECT edited_at INTO ts FROM session_events WHERE id = e1;
    IF ts IS NULL THEN RAISE EXCEPTION '272: user update did not stamp'; END IF;
    UPDATE session_events SET edited_at = ts - interval '10 minutes' WHERE id = e1; -- move it off now() for the checks below
    ts := ts - interval '10 minutes';
    UPDATE session_events SET event_temp = 6.5 WHERE id = e1;
    IF (SELECT edited_at FROM session_events WHERE id = e1) IS DISTINCT FROM ts THEN RAISE EXCEPTION '272: system write stamped'; END IF;
    -- a client that sends its own edited_at keeps it
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
    UPDATE session_events SET notes = 'pwa', edited_at = ts + interval '1 second' WHERE id = e1;
    PERFORM set_config('request.jwt.claims', '', true);
    ts := ts + interval '1 second';
    IF (SELECT edited_at FROM session_events WHERE id = e1) IS DISTINCT FROM ts THEN RAISE EXCEPTION '272: sent edited_at not kept'; END IF;

    -- Verify 3
    res := diary_upload_events(jsonb_build_array(ev || '{"notes":"phone2"}'));
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'stale' OR (SELECT notes FROM session_events WHERE id = e1) <> 'pwa' THEN
      RAISE EXCEPTION '272: stale without edited_at: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev || jsonb_build_object('notes', 'phone2', 'edited_at', ts - interval '1 minute')));
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'stale' THEN RAISE EXCEPTION '272: earlier edit: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev || jsonb_build_object('notes', 'phone2', 'edited_at', ts)));
    IF (res->>'written')::int <> 0 THEN RAISE EXCEPTION '272: equal edit: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev || jsonb_build_object('notes', 'phone3', 'edited_at', ts + interval '1 minute')));
    IF (res->>'written')::int <> 1 OR NOT EXISTS (SELECT 1 FROM session_events WHERE id = e1 AND notes = 'phone3' AND edited_at = ts + interval '1 minute') THEN
      RAISE EXCEPTION '272: later edit: %', res; END IF;

    -- Verify 6: a clock a day ahead is stored as now()
    res := diary_upload_events(jsonb_build_array(jsonb_build_object('id', e2, 'session_id', s, 'event_type', 'blank', 'sort_order', 2, 'edited_at', now() + interval '1 day')));
    IF (res->>'written')::int <> 1 OR (SELECT edited_at FROM session_events WHERE id = e2) <> now() THEN RAISE EXCEPTION '272: future clock: %', res; END IF;

    -- Verify 5: delete -> tombstone; older upload skipped; later edit restores and clears it
    DELETE FROM session_events WHERE id = e1;
    SELECT deleted_at INTO ts2 FROM diary_tombstones WHERE kind = 'event' AND id = e1 AND session_id = s AND user_id = u;
    IF ts2 IS NULL THEN RAISE EXCEPTION '272: no event tombstone'; END IF;
    res := diary_upload_events(jsonb_build_array(ev));
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'deleted' OR EXISTS (SELECT 1 FROM session_events WHERE id = e1) THEN
      RAISE EXCEPTION '272: deleted event came back: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev || jsonb_build_object('edited_at', ts2)));
    IF (res->>'written')::int <> 0 THEN RAISE EXCEPTION '272: edit not later than the delete: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev || jsonb_build_object('edited_at', ts2 + interval '1 minute')));
    IF (res->>'written')::int <> 1 OR NOT EXISTS (SELECT 1 FROM session_events WHERE id = e1)
       OR EXISTS (SELECT 1 FROM diary_tombstones WHERE kind = 'event' AND id = e1) THEN
      RAISE EXCEPTION '272: later edit after delete: %', res; END IF;

    -- sessions: a user edit beats an upload without edited_at
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
    UPDATE fishing_sessions SET notes = 'pwa' WHERE id = s;
    PERFORM set_config('request.jwt.claims', '', true);
    res := diary_upload_sessions(jsonb_build_array(sess), u);
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'stale' OR (SELECT notes FROM fishing_sessions WHERE id = s) <> 'pwa' THEN
      RAISE EXCEPTION '272: stale session: %', res; END IF;

    -- Verify 7: delete the session -> one session tombstone, none for its events
    DELETE FROM fishing_sessions WHERE id = s;
    SELECT count(*) INTO n FROM diary_tombstones WHERE session_id = s;
    IF n <> 1 OR NOT EXISTS (SELECT 1 FROM diary_tombstones WHERE kind = 'session' AND id = s AND user_id = u) THEN
      RAISE EXCEPTION '272: session delete left % tombstones', n; END IF;
    res := diary_upload_sessions(jsonb_build_array(sess), u);
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'deleted' THEN RAISE EXCEPTION '272: deleted session came back: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev, jsonb_build_object('id', e2, 'session_id', s, 'event_type', 'blank', 'sort_order', 2)));
    IF (res->>'written')::int <> 0 OR res->'skipped'->0->>'reason' <> 'session_deleted' OR res->'skipped'->1->>'reason' <> 'session_deleted'
       OR EXISTS (SELECT 1 FROM session_events WHERE session_id = s) OR EXISTS (SELECT 1 FROM fishing_sessions WHERE id = s) THEN
      RAISE EXCEPTION '272: events of a deleted session: %', res; END IF;
    -- a later edit brings the session back, with its catches
    res := diary_upload_sessions(jsonb_build_array(sess || jsonb_build_object('edited_at', now() + interval '1 minute')), u);
    IF (res->>'written')::int <> 1 OR EXISTS (SELECT 1 FROM diary_tombstones WHERE session_id = s) THEN RAISE EXCEPTION '272: session restore: %', res; END IF;
    res := diary_upload_events(jsonb_build_array(ev));
    IF (res->>'written')::int <> 1 THEN RAISE EXCEPTION '272: event after session restore: %', res; END IF;

    -- a session with no owner (passport) leaves no tombstone
    INSERT INTO fishing_sessions (id, venue_name, session_date, source) VALUES (p, 'Tour Test Water', '2026-12-08', 'passport');
    DELETE FROM fishing_sessions WHERE id = p;
    IF EXISTS (SELECT 1 FROM diary_tombstones WHERE id = p) THEN RAISE EXCEPTION '272: tombstone for an ownerless session'; END IF;

    -- a key that is not a column is refused
    BEGIN
      PERFORM diary_upload_events('[{"id":"00000000-0000-0000-0000-000000000272","nope":1}]');
      RAISE EXCEPTION '272: unknown column accepted';
    EXCEPTION WHEN undefined_column THEN NULL; END;

    RAISE EXCEPTION USING ERRCODE = 'Z0272', MESSAGE = 'rollback successful 272 regression writes';
  EXCEPTION WHEN SQLSTATE 'Z0272' THEN
    RAISE NOTICE '272 last-edit-wins regression tests passed; all test writes rolled back';
  END;
END $tests$;