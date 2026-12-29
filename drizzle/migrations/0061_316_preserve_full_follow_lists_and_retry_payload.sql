ALTER TABLE public.incident_reports ADD COLUMN forward_payload jsonb;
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
  WITH moved AS (DELETE FROM followed_waters WHERE venue_id=p_from RETURNING *)
  INSERT INTO followed_waters(user_id,venue_id,followed_at,level_above_m,level_below_m,rising_fast,good_conditions,closures,updated_at)
   SELECT user_id,p_to,followed_at,level_above_m,level_below_m,rising_fast,good_conditions,closures,updated_at FROM moved ON CONFLICT(user_id,venue_id) DO NOTHING;
  GET DIAGNOSTICS v_follow_moved=ROW_COUNT;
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