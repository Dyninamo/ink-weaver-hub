-- 319: retained ownerless sessions, photo privacy, share expiry, retention and passport cleanup.
ALTER TABLE public.session_summaries ALTER COLUMN user_id DROP NOT NULL;
CREATE OR REPLACE FUNCTION public._km(lat1 float8,lon1 float8,lat2 float8,lon2 float8) RETURNS float8
LANGUAGE sql IMMUTABLE STRICT SET search_path=public AS $fn$
 SELECT 6371 * 2 * asin(sqrt(least(1.0,greatest(0.0,
 power(sin(radians(lat2-lat1)/2),2)+cos(radians(lat1))*cos(radians(lat2))*power(sin(radians(lon2-lon1)/2),2)))));
$fn$;
REVOKE EXECUTE ON FUNCTION public._km(float8,float8,float8,float8) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._km(float8,float8,float8,float8) TO service_role;
CREATE OR REPLACE FUNCTION public.delete_account(p_user uuid, p_source text, p_dry_run boolean, p_delete_shared boolean DEFAULT false)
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
  v_kept := CASE WHEN p_delete_shared THEN '{}'::uuid[] ELSE v_all END;
  IF p_dry_run THEN
    RETURN jsonb_build_object('sessions_kept', cardinality(v_kept),
                              'sessions_deleted', cardinality(v_all) - cardinality(v_kept));
  END IF;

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
  UPDATE venue_email_searches SET session_id = NULL
   WHERE session_id IN (SELECT x::text FROM unnest(v_all) x);
  UPDATE admin_access_log SET angler_id = v_row.deletion_id, session_id = NULL WHERE angler_id = p_user;

  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO v_venues FROM (
    SELECT venue_id AS x FROM fishing_sessions WHERE user_id = p_user AND venue_id IS NOT NULL
    UNION SELECT venue_id FROM session_summaries WHERE user_id = p_user AND venue_id IS NOT NULL) q;

  -- 4b. Anonymise all retained sessions. Missing venue positions fail closed.
  UPDATE fishing_sessions SET user_id=NULL, notes=NULL, angler_name=NULL, angler_location=NULL,
    spot_name=NULL, plan=NULL, source_id=NULL WHERE id=ANY(v_kept);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := v_counts || jsonb_build_object('anonymised_sessions',n);
  n:=0;
  UPDATE fishing_sessions s SET latitude=NULL,longitude=NULL,gps_altitude=NULL
    WHERE s.id=ANY(v_kept) AND (s.latitude IS NOT NULL OR s.longitude IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM venues_new v WHERE v.venue_id=s.venue_id AND public._km(s.latitude,s.longitude,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := jsonb_set(v_counts,'{positions_cleared}',to_jsonb(coalesce((v_counts->>'positions_cleared')::int,0)+n));
  UPDATE fishing_sessions s SET gps_start_lat=NULL,gps_start_lon=NULL
    WHERE s.id=ANY(v_kept) AND (s.gps_start_lat IS NOT NULL OR s.gps_start_lon IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM venues_new v WHERE v.venue_id=s.venue_id AND public._km(s.gps_start_lat,s.gps_start_lon,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := jsonb_set(v_counts,'{positions_cleared}',to_jsonb(coalesce((v_counts->>'positions_cleared')::int,0)+n));
  UPDATE fishing_sessions s SET end_latitude=NULL,end_longitude=NULL
    WHERE s.id=ANY(v_kept) AND (s.end_latitude IS NOT NULL OR s.end_longitude IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM venues_new v WHERE v.venue_id=s.venue_id AND public._km(s.end_latitude,s.end_longitude,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := jsonb_set(v_counts,'{positions_cleared}',to_jsonb(coalesce((v_counts->>'positions_cleared')::int,0)+n));
  UPDATE session_events SET notes=NULL,voice_transcript=NULL,photo_url=NULL,spot=NULL,change_reason=NULL WHERE session_id=ANY(v_kept);
  UPDATE session_events e SET latitude=NULL,longitude=NULL,gps_altitude=NULL,gps_accuracy=NULL
    WHERE e.session_id=ANY(v_kept) AND NOT EXISTS(SELECT 1 FROM fishing_sessions s JOIN venues_new v ON v.venue_id=s.venue_id
      WHERE s.id=e.session_id AND public._km(e.latitude,e.longitude,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := jsonb_set(v_counts,'{positions_cleared}',to_jsonb(coalesce((v_counts->>'positions_cleared')::int,0)+n));
  UPDATE session_events e SET gps_latitude=NULL,gps_longitude=NULL,gps_altitude=NULL,gps_accuracy=NULL
    WHERE e.session_id=ANY(v_kept) AND NOT EXISTS(SELECT 1 FROM fishing_sessions s JOIN venues_new v ON v.venue_id=s.venue_id
      WHERE s.id=e.session_id AND public._km(e.gps_latitude,e.gps_longitude,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := jsonb_set(v_counts,'{positions_cleared}',to_jsonb(coalesce((v_counts->>'positions_cleared')::int,0)+n));
  DELETE FROM session_trails t WHERE t.session_id=ANY(v_kept) AND NOT EXISTS(
    SELECT 1 FROM fishing_sessions s JOIN venues_new v ON v.venue_id=s.venue_id
    WHERE s.id=t.session_id AND public._km(t.latitude,t.longitude,v.latitude,v.longitude)<=3);
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := v_counts || jsonb_build_object('trail_points_removed',n);
  UPDATE session_rods SET name=NULL WHERE session_id=ANY(v_kept);
  UPDATE session_summaries SET user_id=NULL WHERE session_id=ANY(v_kept);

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

  DELETE FROM session_summaries WHERE user_id=p_user;
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := v_counts || jsonb_build_object('session_summaries',n);
  DELETE FROM fishing_sessions WHERE user_id=p_user;
  GET DIAGNOSTICS n=ROW_COUNT; v_counts := v_counts || jsonb_build_object('fishing_sessions',n);

  FOREACH t IN ARRAY ARRAY['queries', 'angler_venue_stats',
      'rod_tree_migration', 'rod_tree_migration_log', 'angler_rigs', 'angler_lines', 'user_presets',
      'user_rod_setups', 'user_venue_favourites', 'user_venue_history', 'user_venue_submissions',
      'venue_preferences', 'ai_usage_daily', 'outbound_email_log', 'app_events', 'verification_codes',
      'fishery_managers'] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING p_user;
    GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object(t, n);
  END LOOP;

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


UPDATE public.notable_fish SET exif_latitude=NULL,exif_longitude=NULL,exif_device=NULL
 WHERE exif_latitude IS NOT NULL OR exif_longitude IS NOT NULL OR exif_device IS NOT NULL;
COMMENT ON COLUMN public.notable_fish.photo_url IS 'Storage path, not a public URL. Readers create a signed URL valid for one hour.';
DROP POLICY IF EXISTS "Users can insert own notable fish" ON public.notable_fish;
DROP POLICY IF EXISTS "Users can update own notable fish" ON public.notable_fish;
REVOKE INSERT,UPDATE ON public.notable_fish FROM anon,authenticated;
GRANT ALL ON public.notable_fish TO service_role;
ALTER TABLE public.shared_reports ALTER COLUMN expires_at SET DEFAULT now()+interval '30 days';
UPDATE public.share_links SET expires_at=now()+interval '30 days' WHERE expires_at IS NULL;
UPDATE public.shared_reports SET expires_at=now()+interval '30 days' WHERE expires_at IS NULL;
CREATE OR REPLACE FUNCTION public.retention_sweep() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE counts jsonb:='{}'; n int;
BEGIN
 DELETE FROM app_events WHERE server_time<now()-interval '12 months';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('app_events',n);
 DELETE FROM outbound_email_log WHERE sent_at<now()-interval '12 months';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('outbound_email_log',n);
 DELETE FROM queries WHERE created_at<now()-interval '2 years';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('queries',n);
 DELETE FROM user_queries WHERE created_at<now()-interval '2 years';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('user_queries',n);
 DELETE FROM query_cache WHERE expires_at<now() OR created_at<now()-interval '2 years';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('query_cache',n);
 DELETE FROM admin_access_log WHERE at<now()-interval '2 years';
 GET DIAGNOSTICS n=ROW_COUNT; counts:=counts||jsonb_build_object('admin_access_log',n);
 PERFORM account_deletions_cleanup();
 RETURN counts;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.retention_sweep() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.retention_sweep() TO service_role;
DO $cron$ DECLARE j record; BEGIN
 FOR j IN SELECT jobid FROM cron.job WHERE jobname='retention-sweep' LOOP PERFORM cron.unschedule(j.jobid); END LOOP;
 PERFORM cron.schedule('retention-sweep','15 3 * * *','SELECT public.retention_sweep();');
END $cron$;
ALTER TABLE public.user_profiles DROP COLUMN angler_id;
DROP TABLE public.angler_type_weights;
DROP TABLE public.angler_profiles;
-- All regression writes, including deletion of the test profile and retention deletes, roll back.
DO $test$
DECLARE u uuid:='1590992b-b73b-409d-9062-88f7748ea7ff'; v text;
 s uuid; s2 uuid; near_id uuid; far_id uuid; r jsonb; mode boolean;
 old_event bigint; young_event bigint;
BEGIN
 SELECT id INTO v FROM test_fixtures WHERE kind='venue' AND agent='lovable' ORDER BY id LIMIT 1;
 IF v IS NULL OR NOT EXISTS(SELECT 1 FROM user_profiles WHERE id=u) THEN RAISE EXCEPTION '319 missing Lovable fixtures'; END IF;
 FOREACH mode IN ARRAY ARRAY[false,true] LOOP
  BEGIN
   s:=gen_random_uuid(); s2:=gen_random_uuid(); near_id:=gen_random_uuid(); far_id:=gen_random_uuid();
   UPDATE venues_new SET latitude=52,longitude=0 WHERE venue_id=v;
   INSERT INTO user_preferences(user_id,share_diary_for_advice) VALUES(u,true)
    ON CONFLICT(user_id) DO UPDATE SET share_diary_for_advice=true;
   INSERT INTO fishing_sessions(id,user_id,venue_id,venue_name,session_date,is_active,notes,latitude,longitude)
    VALUES(s,u,v,'Lovable Test Stillwater',current_date,false,'private name',52.009,0),
          (s2,u,v,'Lovable Test Stillwater',current_date,false,'private note',52.18,0);
   PERFORM set_sessions_unshared(u,ARRAY[s2]);
   INSERT INTO session_events(id,session_id,event_type,sort_order,species,notes,latitude,longitude,gps_latitude,gps_longitude)
    VALUES(near_id,s,'catch',0,'Rainbow trout','near note',52.009,0,52.009,0),
          (far_id,s,'catch',1,'Rainbow trout','far note',52.18,0,52.18,0);
   INSERT INTO session_trails(session_id,sort_order,timestamp,latitude,longitude)
    VALUES(s,0,now(),52.009,0),(s,1,now(),52.18,0);
   INSERT INTO session_summaries(session_id,user_id,venue_id,session_date,total_fish,weather_periods,setup_change_log)
    VALUES(s,u,v,current_date,2,'[]','[]');
   r:=delete_account(u,'web',true,mode);
   IF mode AND (r->>'sessions_kept')::int<>0 THEN RAISE EXCEPTION '319 full-delete dry run keeps sessions'; END IF;
   IF NOT mode AND (r->>'sessions_deleted')::int<>0 THEN RAISE EXCEPTION '319 normal dry run deletes sessions'; END IF;
   r:=delete_account(u,'web',false,mode);
   IF mode THEN
    IF EXISTS(SELECT 1 FROM fishing_sessions WHERE id IN(s,s2)) THEN RAISE EXCEPTION '319 full deletion retained sessions'; END IF;
   ELSE
    IF NOT EXISTS(SELECT 1 FROM fishing_sessions WHERE id=s AND user_id IS NULL AND notes IS NULL)
      OR NOT EXISTS(SELECT 1 FROM fishing_sessions WHERE id=s2 AND user_id IS NULL AND NOT shared_for_advice AND notes IS NULL)
      OR NOT EXISTS(SELECT 1 FROM session_events WHERE id=near_id AND latitude=52.009 AND gps_latitude=52.009 AND notes IS NULL)
      OR NOT EXISTS(SELECT 1 FROM session_events WHERE id=far_id AND latitude IS NULL AND longitude IS NULL AND gps_latitude IS NULL AND notes IS NULL)
      OR (SELECT count(*) FROM session_trails WHERE session_id=s)<>1
      OR NOT EXISTS(SELECT 1 FROM session_summaries WHERE session_id=s AND user_id IS NULL) THEN
      RAISE EXCEPTION '319 anonymisation regression failed';
    END IF;
   END IF;
   RAISE EXCEPTION 'ROLLBACK_319';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_319' THEN RAISE; END IF; END;
 END LOOP;
 BEGIN
  INSERT INTO app_events(user_id,client_time,server_time,event_type) VALUES(u,now(),now()-interval '13 months','319_retention_test') RETURNING id INTO old_event;
  INSERT INTO app_events(user_id,client_time,server_time,event_type) VALUES(u,now(),now()-interval '11 months','319_retention_test') RETURNING id INTO young_event;
  r:=retention_sweep();
  IF EXISTS(SELECT 1 FROM app_events WHERE id=old_event) OR NOT EXISTS(SELECT 1 FROM app_events WHERE id=young_event) THEN RAISE EXCEPTION '319 retention regression failed'; END IF;
  RAISE EXCEPTION 'ROLLBACK_319_RETENTION';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_319_RETENTION' THEN RAISE; END IF; END;
END $test$;
