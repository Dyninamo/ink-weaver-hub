-- ===== 310 Task 1: MET Norway cache =====
CREATE TABLE public.metno_cache (
  key text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  last_modified text,
  body jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.metno_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.metno_cache TO service_role;
ALTER TABLE public.metno_cache ENABLE ROW LEVEL SECURITY;

DROP TABLE public.openweather_cache;

-- ===== 310 Task 2.1a: the sharing stamp =====
ALTER TABLE public.fishing_sessions ADD COLUMN shared_for_advice boolean NOT NULL DEFAULT true;

UPDATE public.fishing_sessions s SET shared_for_advice = false
  FROM public.user_preferences p
 WHERE p.user_id = s.user_id AND p.share_diary_for_advice = false;

CREATE FUNCTION public.fishing_sessions_shared_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Whatever the incoming row says: the angler's setting at the moment the session is made.
    NEW.shared_for_advice := coalesce(
      (SELECT p.share_diary_for_advice FROM user_preferences p WHERE p.user_id = NEW.user_id), true);
  ELSIF NEW.shared_for_advice IS DISTINCT FROM OLD.shared_for_advice THEN
    -- Only set_sessions_unshared() may change it, and only from true to false. It marks its own
    -- transaction with a setting no API role can set; "service role" alone is not the test.
    IF coalesce(current_setting('app.set_sessions_unshared', true), '') = 'on'
       AND OLD.shared_for_advice AND NOT NEW.shared_for_advice THEN
      NULL;
    ELSE
      NEW.shared_for_advice := OLD.shared_for_advice;
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.fishing_sessions_shared_stamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_310_fishing_sessions_shared
  BEFORE INSERT OR UPDATE ON public.fishing_sessions
  FOR EACH ROW EXECUTE FUNCTION public.fishing_sessions_shared_stamp();

CREATE FUNCTION public.set_sessions_unshared(p_user uuid, p_session_ids uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n integer;
BEGIN
  PERFORM set_config('app.set_sessions_unshared', 'on', true);
  UPDATE fishing_sessions SET shared_for_advice = false
   WHERE user_id = p_user AND id = ANY (p_session_ids) AND shared_for_advice;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.set_sessions_unshared', 'off', true);
  RETURN n;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.set_sessions_unshared(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_sessions_unshared(uuid, uuid[]) TO service_role;

-- ===== 2.1b =====
ALTER TABLE public.diary_tombstones ALTER COLUMN user_id DROP NOT NULL;

-- ===== 2.1c =====
CREATE TABLE public.account_deletions (
  deletion_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_hash text UNIQUE,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL CHECK (source IN ('app','web')),
  kept_session_ids uuid[] NOT NULL DEFAULT '{}',
  sessions_deleted integer NOT NULL DEFAULT 0,
  login_deleted_at timestamptz
);
REVOKE ALL ON public.account_deletions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.account_deletions TO service_role;
ALTER TABLE public.account_deletions ENABLE ROW LEVEL SECURITY;

-- ===== 2.1d: old backups =====
DROP TABLE retired._bak_267_rod_index;
DROP TABLE retired._bak_267_species;
DROP TABLE retired._bak_269_home_summaries;
DROP TABLE retired._bak_270_summaries;
DROP TABLE retired._bak_276_session_owner;
DROP TABLE retired._bak_276_test_sessions;
DROP TABLE retired._bak_279_ids;
DROP TABLE retired._bak_279_session_summaries;
DROP TABLE retired._bak_279_sessions;
DROP TABLE retired._bak_279_session_trails;
DROP TABLE retired._bak_279_venue_stats;

-- ===== 2.1e.4: links that must be cuttable =====
ALTER TABLE public.fly_colour_requests ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.content_reports ALTER COLUMN reporter_profile_id DROP NOT NULL;
ALTER TABLE public.stocking_events ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.venue_email_searches ALTER COLUMN session_id DROP NOT NULL;
ALTER TABLE public.social_groups ALTER COLUMN created_by_profile_id DROP NOT NULL;

-- ===== 2.1e step 8, also run by admin-dump-diary =====
CREATE FUNCTION public.account_deletions_cleanup() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE n integer;
BEGIN
  UPDATE account_deletions SET user_hash = NULL, kept_session_ids = '{}'
   WHERE deleted_at < now() - interval '120 days'
     AND (user_hash IS NOT NULL OR kept_session_ids <> '{}');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.account_deletions_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_deletions_cleanup() TO service_role;

-- ===== 2.1e: delete_account =====
CREATE FUNCTION public.delete_account(p_user uuid, p_source text, p_dry_run boolean, p_delete_shared boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_profile uuid; v_all uuid[]; v_kept uuid[]; v_row account_deletions%ROWTYPE;
  v_fish uuid[]; v_witnessed uuid[]; v_venues text[]; v_groups uuid[];
  v_counts jsonb := '{}'::jsonb; n integer; t text; v text;
BEGIN
  IF p_user IS NULL THEN RAISE EXCEPTION 'user required'; END IF;
  IF p_source IS NULL OR p_source NOT IN ('app', 'web') THEN RAISE EXCEPTION 'source must be app or web'; END IF;

  -- 1. one deletion per user at a time
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  SELECT profile_id INTO v_profile FROM user_profiles WHERE id = p_user FOR UPDATE;

  -- 2. the kept list
  SELECT coalesce(array_agg(id), '{}') INTO v_all FROM fishing_sessions WHERE user_id = p_user;
  SELECT coalesce(array_agg(id), '{}') INTO v_kept FROM fishing_sessions WHERE user_id = p_user AND shared_for_advice;
  IF p_dry_run THEN
    RETURN jsonb_build_object('sessions_kept', cardinality(v_kept),
                              'sessions_deleted', cardinality(v_all) - cardinality(v_kept));
  END IF;
  IF p_delete_shared THEN v_kept := '{}'; END IF;

  -- 3. the record of the deletion (no user id: a hash, cleared after 120 days)
  INSERT INTO account_deletions AS a (user_hash, source, kept_session_ids, sessions_deleted)
  VALUES (encode(sha256(convert_to(lower(p_user::text), 'UTF8')), 'hex'), p_source, v_kept,
          cardinality(v_all) - cardinality(v_kept))
  ON CONFLICT (user_hash) DO UPDATE
    SET kept_session_ids = ARRAY(SELECT DISTINCT x FROM unnest(a.kept_session_ids || excluded.kept_session_ids) x)
  RETURNING * INTO v_row;

  -- 4. cut links, keep rows
  UPDATE venue_requests SET user_id = NULL, user_notes = NULL, full_query = queried_name WHERE user_id = p_user;
  UPDATE fly_colour_requests SET user_id = NULL WHERE user_id = p_user;
  UPDATE content_reports SET reporter_profile_id = NULL WHERE reporter_profile_id = v_profile;
  UPDATE stocking_events SET created_by = NULL
   WHERE created_by IN (SELECT id FROM fishery_managers WHERE user_id = p_user);
  UPDATE fishery_managers SET invited_by = NULL WHERE invited_by = p_user AND user_id <> p_user;
  UPDATE group_memberships SET invited_by_profile_id = NULL
   WHERE invited_by_profile_id = v_profile AND profile_id <> v_profile;
  UPDATE user_profiles SET angler_id = NULL WHERE id = p_user;
  UPDATE venue_email_searches SET session_id = NULL
   WHERE session_id IN (SELECT x::text FROM unnest(v_all) x);
  UPDATE admin_access_log SET angler_id = v_row.deletion_id, session_id = NULL WHERE angler_id = p_user;

  -- 5. delete this user's rows, children first
  DELETE FROM share_links WHERE profile_id = v_profile OR session_id IN (SELECT x::text FROM unnest(v_all) x);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('share_links', n);

  SELECT coalesce(array_agg(fish_id), '{}') INTO v_fish FROM notable_fish WHERE profile_id = v_profile;
  SELECT coalesce(array_agg(DISTINCT fish_id), '{}') INTO v_witnessed
    FROM fish_witnesses WHERE profile_id = v_profile AND fish_id <> ALL (v_fish);
  DELETE FROM fish_witnesses WHERE profile_id = v_profile OR fish_id = ANY (v_fish);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('fish_witnesses', n);
  UPDATE notable_fish f SET n_witnesses = (SELECT count(*) FROM fish_witnesses w WHERE w.fish_id = f.fish_id)
   WHERE f.fish_id = ANY (v_witnessed);

  DELETE FROM leaderboard_entries WHERE profile_id = v_profile OR fish_id = ANY (v_fish);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('leaderboard_entries', n);
  DELETE FROM verification_scores WHERE fish_id = ANY (v_fish);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('verification_scores', n);
  DELETE FROM notable_fish WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('notable_fish', n);
  DELETE FROM notification_logs WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('notification_logs', n);
  DELETE FROM card_reactions WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('card_reactions', n);
  -- another angler's answer to one of this user's replies stays, without its parent
  UPDATE card_replies SET parent_reply_id = NULL
   WHERE profile_id <> v_profile
     AND parent_reply_id IN (SELECT reply_id FROM card_replies WHERE profile_id = v_profile);
  DELETE FROM card_replies WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('card_replies', n);
  DELETE FROM social_cards WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('social_cards', n);
  DELETE FROM group_memberships WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('group_memberships', n);

  -- (step 4) a group this user made: kept without a maker when it has another member, else deleted
  UPDATE social_groups g SET created_by_profile_id = NULL
   WHERE g.created_by_profile_id = v_profile
     AND EXISTS (SELECT 1 FROM group_memberships m WHERE m.group_id = g.group_id);
  SELECT coalesce(array_agg(group_id), '{}') INTO v_groups FROM social_groups WHERE created_by_profile_id = v_profile;
  DELETE FROM share_links WHERE group_id = ANY (v_groups);
  DELETE FROM leaderboard_entries WHERE group_id = ANY (v_groups);
  DELETE FROM social_groups WHERE group_id = ANY (v_groups);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('social_groups', n);

  DELETE FROM user_blocks WHERE blocker_profile_id = v_profile OR blocked_profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('user_blocks', n);
  DELETE FROM venue_affiliations WHERE profile_id = v_profile;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('venue_affiliations', n);

  FOREACH t IN ARRAY ARRAY['venue_outreach', 'user_queries'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING p_user;
    GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object(t, n);
  END LOOP;
  DELETE FROM shared_reports WHERE created_by = p_user
     OR query_id IN (SELECT id FROM queries WHERE user_id = p_user);
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('shared_reports', n);

  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO v_venues FROM (
    SELECT venue_id AS x FROM fishing_sessions WHERE user_id = p_user AND venue_id IS NOT NULL
    UNION SELECT venue_id FROM session_summaries WHERE user_id = p_user AND venue_id IS NOT NULL) q;

  FOREACH t IN ARRAY ARRAY['queries', 'session_summaries', 'angler_venue_stats', 'fishing_sessions',
      'rod_tree_migration', 'rod_tree_migration_log', 'angler_rigs', 'angler_lines', 'user_presets',
      'user_rod_setups', 'user_venue_favourites', 'user_venue_history', 'user_venue_submissions',
      'venue_preferences', 'ai_usage_daily', 'outbound_email_log', 'app_events', 'verification_codes',
      'fishery_managers'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING p_user;
    GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object(t, n);
  END LOOP;

  -- angler_profiles: a row loaded from passports or reports and linked later is unlinked and kept;
  -- any other row with this user id was made for the login and goes.
  UPDATE angler_profiles a SET user_id = NULL
   WHERE a.user_id = p_user
     AND (a.source IN ('passport', 'report', 'reports')
          OR EXISTS (SELECT 1 FROM user_profiles up WHERE up.angler_id = a.id));
  DELETE FROM angler_profiles WHERE user_id = p_user;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('angler_profiles', n);

  DELETE FROM user_preferences WHERE user_id = p_user;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('user_preferences', n);
  DELETE FROM user_profiles WHERE id = p_user;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('user_profiles', n);

  -- 6. the tombstones stay for master's pull, without the user
  UPDATE diary_tombstones SET user_id = NULL WHERE user_id = p_user;

  -- 7. venue figures without this angler
  FOREACH v IN ARRAY v_venues LOOP
    PERFORM recompute_venue_stats(v);
  END LOOP;

  -- 8. old records lose their hash and kept list
  PERFORM account_deletions_cleanup();

  -- 9.
  RETURN jsonb_build_object('deletion_id', v_row.deletion_id,
                            'sessions_kept', cardinality(v_row.kept_session_ids),
                            'sessions_deleted', v_row.sessions_deleted,
                            'deleted', v_counts);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.delete_account(uuid, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account(uuid, text, boolean, boolean) TO service_role;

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