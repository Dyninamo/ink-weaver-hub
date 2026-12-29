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
   UPDATE fishing_sessions SET latitude=NULL,longitude=NULL,gps_altitude=200 WHERE id=s2;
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
      OR NOT EXISTS(SELECT 1 FROM fishing_sessions WHERE id=s2 AND user_id IS NULL AND NOT shared_for_advice AND notes IS NULL AND gps_altitude IS NULL)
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
