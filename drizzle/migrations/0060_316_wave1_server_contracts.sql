CREATE TABLE public.followed_waters (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.user_profiles(id) ON DELETE CASCADE,
 venue_id text NOT NULL REFERENCES public.venues_new(venue_id),
 followed_at timestamptz DEFAULT now(), level_above_m real, level_below_m real,
 rising_fast boolean DEFAULT false, good_conditions boolean DEFAULT false, closures boolean DEFAULT true,
 updated_at timestamptz DEFAULT now(), PRIMARY KEY (user_id, venue_id));
REVOKE ALL ON public.followed_waters FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.followed_waters TO authenticated;
GRANT ALL ON public.followed_waters TO service_role;
ALTER TABLE public.followed_waters ENABLE ROW LEVEL SECURITY;
CREATE POLICY followed_waters_owner ON public.followed_waters FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX followed_waters_venue_idx ON public.followed_waters(venue_id);
CREATE FUNCTION public.followed_waters_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 0));
 IF (SELECT count(*) FROM followed_waters WHERE user_id = NEW.user_id AND venue_id <> NEW.venue_id) >= 30 THEN
  RAISE EXCEPTION 'at most 30 followed waters' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.followed_waters_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.followed_waters_limit() TO service_role;
CREATE TRIGGER followed_waters_limit BEFORE INSERT ON public.followed_waters FOR EACH ROW EXECUTE FUNCTION public.followed_waters_limit();
CREATE TABLE public.push_devices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.user_profiles(id) ON DELETE CASCADE,
 token text NOT NULL UNIQUE, platform text CHECK (platform IN ('android', 'ios')), app_version text,
 registered_at timestamptz DEFAULT now(), last_seen_at timestamptz DEFAULT now());
REVOKE ALL ON public.push_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_devices TO authenticated;
GRANT ALL ON public.push_devices TO service_role;
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY push_devices_owner ON public.push_devices FOR ALL TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX push_devices_user_idx ON public.push_devices(user_id);
CREATE FUNCTION public.register_push_device(p_token text, p_platform text, p_app_version text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
 IF auth.uid() IS NULL OR p_token IS NULL OR length(p_token) NOT BETWEEN 1 AND 4096 OR p_platform IS NULL OR p_platform NOT IN ('android','ios') OR length(p_app_version) > 128 THEN
  RAISE EXCEPTION 'invalid push device' USING ERRCODE='22023';
 END IF;
 INSERT INTO push_devices(user_id,token,platform,app_version) VALUES(auth.uid(),p_token,p_platform,p_app_version)
 ON CONFLICT(token) DO UPDATE SET user_id=auth.uid(),platform=excluded.platform,app_version=excluded.app_version,last_seen_at=now();
END $fn$;
REVOKE EXECUTE ON FUNCTION public.register_push_device(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_push_device(text,text,text) TO authenticated;
CREATE TABLE public.incident_reports (
 id uuid PRIMARY KEY, user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.user_profiles(id) ON DELETE CASCADE,
 created_at timestamptz DEFAULT now(), kind text NOT NULL, note text,
 latitude double precision, longitude double precision, accuracy_m real,
 venue_id text, photo_count integer DEFAULT 0, forwarded_to text[], forwarded_at timestamptz);
REVOKE ALL ON public.incident_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.incident_reports TO authenticated;
GRANT ALL ON public.incident_reports TO service_role;
ALTER TABLE public.incident_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY incident_reports_select ON public.incident_reports FOR SELECT TO authenticated USING (user_id=(select auth.uid()) OR (select public.is_admin()));
CREATE INDEX incident_reports_user_created_idx ON public.incident_reports(user_id,created_at DESC);
CREATE FUNCTION public.claim_incident_report(p_user uuid,p_report jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE r public.incident_reports%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('incident:' || (p_report->>'id'),0));
 SELECT * INTO r FROM incident_reports WHERE id=(p_report->>'id')::uuid;
 IF FOUND THEN
  IF r.user_id<>p_user THEN RETURN jsonb_build_object('status',409,'error','id in use'); END IF;
  RETURN jsonb_build_object('status',200,'report',to_jsonb(r));
 END IF;
 IF NOT public.consume_ai_quota(p_user,'report-incident',5) THEN RETURN jsonb_build_object('status',429,'error','daily limit reached'); END IF;
 INSERT INTO incident_reports(id,user_id,created_at,kind,note,latitude,longitude,accuracy_m,venue_id,photo_count)
 VALUES((p_report->>'id')::uuid,p_user,coalesce((p_report->>'created_at')::timestamptz,now()),p_report->>'kind',p_report->>'note',
 (p_report->>'latitude')::double precision,(p_report->>'longitude')::double precision,(p_report->>'accuracy_m')::real,p_report->>'venue_id',(p_report->>'photo_count')::integer) RETURNING * INTO r;
 RETURN jsonb_build_object('status',200,'report',to_jsonb(r));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.claim_incident_report(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_incident_report(uuid,jsonb) TO service_role;
ALTER TABLE public.venues_new ADD COLUMN IF NOT EXISTS incident_email text;
CREATE POLICY incident_photos_owner_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='incident-photos' AND name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}/[1-3]\.jpg$'));
CREATE POLICY incident_photos_admin_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='incident-photos' AND (select public.is_admin()));
ALTER TABLE public.session_events DROP CONSTRAINT IF EXISTS session_events_event_type_check;
ALTER TABLE public.session_events ADD CONSTRAINT session_events_event_type_check CHECK (event_type IN ('catch','blank','change','got_away','tip'));
ALTER TABLE public.session_events ADD COLUMN IF NOT EXISTS tip_kind text CHECK (tip_kind IS NULL OR tip_kind IN ('weather','quiet','plan')), ADD COLUMN IF NOT EXISTS tip_title text, ADD COLUMN IF NOT EXISTS tip_body text, ADD COLUMN IF NOT EXISTS tip_fly text;
CREATE OR REPLACE FUNCTION public.merge_venue(p_from text,p_to text,p_dry_run boolean DEFAULT true) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE v_name text; v_refs jsonb; v_out jsonb; v_follow_count bigint; v_follow_moved bigint;
BEGIN
 IF p_from IS NULL OR p_to IS NULL OR p_from=p_to THEN RAISE EXCEPTION 'merge_venue: need two different venue ids'; END IF;
 SELECT name INTO v_name FROM venues_new WHERE venue_id=p_from FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'merge_venue: % does not exist',p_from; END IF;
 PERFORM 1 FROM venues_new WHERE venue_id=p_to FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'merge_venue: % does not exist',p_to; END IF;
 BEGIN
  SELECT count(*) INTO v_follow_count FROM followed_waters WHERE venue_id=p_from;
  INSERT INTO followed_waters(user_id,venue_id,followed_at,level_above_m,level_below_m,rising_fast,good_conditions,closures,updated_at)
   SELECT user_id,p_to,followed_at,level_above_m,level_below_m,rising_fast,good_conditions,closures,updated_at FROM followed_waters WHERE venue_id=p_from ON CONFLICT(user_id,venue_id) DO NOTHING;
  GET DIAGNOSTICS v_follow_moved=ROW_COUNT;
  DELETE FROM followed_waters WHERE venue_id=p_from;
  v_refs:=_venue_repoint(p_from,p_to);
  IF v_follow_count>0 THEN v_refs:=v_refs || jsonb_build_object('table','followed_waters','column','venue_id','foreign_key',true,'rows',v_follow_count,'duplicates_removed',v_follow_count-v_follow_moved,'moved',v_follow_moved); END IF;
  DELETE FROM venues_new WHERE venue_id=p_from;
  v_out:=jsonb_build_object('action','merge','from',p_from,'from_name',v_name,'to',p_to,'dry_run',p_dry_run,'references',v_refs);
  IF p_dry_run THEN RAISE EXCEPTION USING errcode='P0001',message='dry-run rollback'; END IF;
  INSERT INTO venue_merge_log(action,from_venue_id,to_venue_id,from_name,details) VALUES('merge',p_from,p_to,v_name,v_out);
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF sqlerrm<>'dry-run rollback' THEN RAISE; END IF;
 END;
 RETURN v_out;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.merge_venue(text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_venue(text,text,boolean) TO service_role;