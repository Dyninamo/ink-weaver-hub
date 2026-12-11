-- ===== 310 check (supabase/tests/310_delete_account.sql): every write below is rolled back =====
DO $t$
DECLARE
  u uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';  -- the Lovable test login
  s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  r jsonb; b boolean; k uuid[]; n_shared integer; n_all integer;
BEGIN
  IF has_function_privilege('anon', 'public.delete_account(uuid,text,boolean,boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delete_account(uuid,text,boolean,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.set_sessions_unshared(uuid,uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.set_sessions_unshared(uuid,uuid[])', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.account_deletions_cleanup()', 'EXECUTE') THEN
    RAISE EXCEPTION '310: a deletion function is executable by anon or authenticated';
  END IF;
  IF has_table_privilege('anon', 'public.account_deletions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.account_deletions', 'SELECT')
     OR has_table_privilege('anon', 'public.metno_cache', 'SELECT')
     OR has_table_privilege('authenticated', 'public.metno_cache', 'SELECT') THEN
    RAISE EXCEPTION '310: account_deletions or metno_cache is readable by anon or authenticated';
  END IF;
  IF encode(sha256(convert_to(lower('1ADA04F4-C2D6-46B6-8E3B-5C6CA01C04E5'), 'UTF8')), 'hex')
     <> '05900c4b7ae84d929e0aa81da179c9877f364b41dc958353eb83cea2a20c07b3' THEN
    RAISE EXCEPTION '310: the user hash is not the SHA-256 of the lower-case id';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_profiles WHERE id = u) THEN
    RAISE EXCEPTION '310: the Lovable test login has no profile to test with';
  END IF;

  BEGIN
    INSERT INTO user_preferences (user_id, share_diary_for_advice) VALUES (u, true)
      ON CONFLICT (user_id) DO UPDATE SET share_diary_for_advice = true;
    INSERT INTO fishing_sessions (id, user_id, venue_name, session_date, is_active, shared_for_advice)
      VALUES (s, u, 'Lovable Test Stillwater', current_date, false, false);
    SELECT shared_for_advice INTO b FROM fishing_sessions WHERE id = s;
    IF b IS NOT TRUE THEN RAISE EXCEPTION '310: a new session did not take the setting (true)'; END IF;

    UPDATE fishing_sessions SET shared_for_advice = false WHERE id = s;
    SELECT shared_for_advice INTO b FROM fishing_sessions WHERE id = s;
    IF b IS NOT TRUE THEN RAISE EXCEPTION '310: a plain update changed the stamp'; END IF;

    PERFORM diary_upload_sessions(jsonb_build_array(jsonb_build_object(
      'id', s, 'user_id', u, 'venue_name', 'Lovable Test Stillwater', 'session_date', current_date,
      'is_active', false, 'shared_for_advice', false, 'notes', '310 upload', 'edited_at', now())), u);
    IF NOT EXISTS (SELECT 1 FROM fishing_sessions WHERE id = s AND notes = '310 upload' AND shared_for_advice) THEN
      RAISE EXCEPTION '310: an upload carrying the column changed the stamp (or did not write)';
    END IF;

    IF set_sessions_unshared(u, ARRAY[s]) <> 1 THEN RAISE EXCEPTION '310: set_sessions_unshared changed no row'; END IF;
    SELECT shared_for_advice INTO b FROM fishing_sessions WHERE id = s;
    IF b IS NOT FALSE THEN RAISE EXCEPTION '310: set_sessions_unshared did not turn the stamp off'; END IF;

    UPDATE fishing_sessions SET shared_for_advice = true WHERE id = s;
    PERFORM set_sessions_unshared(u, ARRAY[s]);
    SELECT shared_for_advice INTO b FROM fishing_sessions WHERE id = s;
    IF b IS NOT FALSE THEN RAISE EXCEPTION '310: the stamp went from false to true'; END IF;

    UPDATE user_preferences SET share_diary_for_advice = false WHERE user_id = u;
    INSERT INTO fishing_sessions (id, user_id, venue_name, session_date, is_active, shared_for_advice)
      VALUES (s2, u, 'Lovable Test Stillwater', current_date, false, true);
    SELECT shared_for_advice INTO b FROM fishing_sessions WHERE id = s2;
    IF b IS NOT FALSE THEN RAISE EXCEPTION '310: a new session did not take the setting (false)'; END IF;

    SELECT count(*) FILTER (WHERE shared_for_advice), count(*) INTO n_shared, n_all FROM fishing_sessions WHERE user_id = u;
    r := delete_account(u, 'app', true, false);
    IF (r ->> 'sessions_kept')::int <> n_shared OR (r ->> 'sessions_deleted')::int <> n_all - n_shared
       OR NOT EXISTS (SELECT 1 FROM fishing_sessions WHERE id = s) THEN
      RAISE EXCEPTION '310: the dry run counted wrongly or changed something: %', r;
    END IF;

    r := delete_account(u, 'web', false, true);
    SELECT kept_session_ids INTO k FROM account_deletions WHERE deletion_id = (r ->> 'deletion_id')::uuid;
    IF k IS NULL OR cardinality(k) <> 0 OR (r ->> 'sessions_kept')::int <> 0 OR (r ->> 'sessions_deleted')::int <> n_all THEN
      RAISE EXCEPTION '310: delete_shared did not give an empty kept list: %', r;
    END IF;
    IF EXISTS (SELECT 1 FROM fishing_sessions WHERE user_id = u) OR EXISTS (SELECT 1 FROM user_profiles WHERE id = u)
       OR EXISTS (SELECT 1 FROM user_preferences WHERE user_id = u)
       OR EXISTS (SELECT 1 FROM diary_tombstones WHERE user_id = u)
       OR NOT EXISTS (SELECT 1 FROM diary_tombstones WHERE kind = 'session' AND id = s AND user_id IS NULL) THEN
      RAISE EXCEPTION '310: delete_account left rows behind, or left no tombstone';
    END IF;
    RAISE EXCEPTION 'ROLLBACK_310';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'ROLLBACK_310' THEN RAISE; END IF;
  END;
END $t$;
