-- Run with a privileged database session via Lovable migration tooling.
-- All test data/registrations/runs roll back; identity sequences may advance.
-- Transactional regression suite: a private SQLSTATE rolls back every test write.
DO $tests$
DECLARE r uuid; result jsonb; key_name text; payload_name text; n integer;
  row_data jsonb; rows_data jsonb; item record; rejected boolean; excluded_cols text[];
BEGIN
  IF EXISTS (SELECT 1 FROM public.report_method_rankings WHERE method IS DISTINCT FROM method_name) THEN RAISE EXCEPTION '257: backfill mismatch'; END IF;
  IF has_function_privilege('anon','public.sync_stage(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.sync_stage(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('anon','public.sync_finish(uuid,integer,boolean)','EXECUTE') OR has_function_privilege('authenticated','public.sync_finish(uuid,integer,boolean)','EXECUTE') OR NOT has_function_privilege('service_role','public.sync_stage(uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.sync_finish(uuid,integer,boolean)','EXECUTE') THEN RAISE EXCEPTION '257: publishing privileges changed'; END IF;
  BEGIN
    INSERT INTO public.report_method_rankings(venue_name,month,method,mention_count) VALUES ('__257_compatibility_test__',1,'old',1);
    INSERT INTO public.report_method_rankings(venue_name,month,method,mention_count) VALUES ('__257_compatibility_test__',1,'old',2) ON CONFLICT (venue_name,month,method) DO UPDATE SET mention_count=excluded.mention_count;
    IF NOT EXISTS (SELECT 1 FROM public.report_method_rankings WHERE venue_name='__257_compatibility_test__' AND method_name='old' AND mention_count=2) THEN RAISE EXCEPTION '257: legacy primary-key upsert'; END IF;
    UPDATE public.report_method_rankings SET method='old-edited' WHERE venue_name='__257_compatibility_test__';
    IF NOT EXISTS (SELECT 1 FROM public.report_method_rankings WHERE venue_name='__257_compatibility_test__' AND method_name='old-edited') THEN RAISE EXCEPTION '257: old-name update'; END IF;
    UPDATE public.report_method_rankings SET method_name='new-edited' WHERE venue_name='__257_compatibility_test__';
    IF NOT EXISTS (SELECT 1 FROM public.report_method_rankings WHERE venue_name='__257_compatibility_test__' AND method='new-edited') THEN RAISE EXCEPTION '257: new-name update'; END IF;
    INSERT INTO public.report_method_rankings(venue_name,month,method_name,mention_count) VALUES ('__257_compatibility_test__',2,'new',3) ON CONFLICT (venue_name,month,method_name) DO UPDATE SET mention_count=excluded.mention_count;
    rejected:=false;
    BEGIN INSERT INTO public.report_method_rankings(venue_name,month,method,method_name) VALUES ('__257_compatibility_test__',3,'a','b'); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION '257: conflicting direct aliases accepted'; END IF;
    FOREACH key_name IN ARRAY ARRAY['method','method_name'] LOOP
      FOREACH payload_name IN ARRAY ARRAY['method','method_name'] LOOP
        PERFORM public.sync_register('report_method_rankings',ARRAY['venue_name','month',key_name],'tombstone',true,NULL);
        r:=public.sync_begin('report_method_rankings');
        PERFORM public.sync_stage(r,'upsert',jsonb_build_array(jsonb_build_object('venue_name','__257_compatibility_test__','month',4,payload_name,'published','mention_count',7)));
        result:=public.sync_finish(r,1);
        IF result->>'status' IS DISTINCT FROM 'applied' OR NOT EXISTS (SELECT 1 FROM public.report_method_rankings WHERE venue_name='__257_compatibility_test__' AND month=4 AND method='published' AND method_name='published' AND mention_count=7) THEN RAISE EXCEPTION '257: registration %, payload %: %',key_name,payload_name,result; END IF;
      END LOOP;
    END LOOP;
    r:=public.sync_begin('report_method_rankings'); rejected:=false;
    BEGIN PERFORM public.sync_stage(r,'upsert','[{"venue_name":"__257_compatibility_test__","month":1,"method":"a","method_name":"b"}]'); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION '257: conflicting staged aliases accepted'; END IF;
    PERFORM public.sync_stage(r,'delete','[{"venue_name":"__257_compatibility_test__","month":4,"method":"published"}]'); result:=public.sync_finish(r,0);
    IF result->>'status' IS DISTINCT FROM 'applied' OR (result->>'deleted')::int<>1 THEN RAISE EXCEPTION '257: legacy tombstone: %',result; END IF;
    FOR item IN SELECT * FROM (VALUES ('pattern_weather_effects',ARRAY['variable','condition_value','water_type_id','month']),('river_recommendation_lookup',ARRAY['scope','scope_id','month','temp_band','species'])) AS targets(table_name,keys) LOOP
      PERFORM public.sync_register(item.table_name,item.keys,'sweep',true,NULL); r:=public.sync_begin(item.table_name);
      -- Exclude identity-always/generated columns, just as the master publisher does.
      SELECT coalesce(array_agg(column_name),ARRAY[]::text[]) INTO excluded_cols FROM information_schema.columns WHERE table_schema='public' AND table_name=item.table_name AND (is_generated<>'NEVER' OR identity_generation='ALWAYS');
      EXECUTE format('select jsonb_agg(to_jsonb(t) - $1), count(*) from public.%I t',item.table_name) INTO rows_data,n USING excluded_cols;
      IF n=0 THEN RAISE EXCEPTION '257: no real data for %',item.table_name; END IF;
      FOR row_data IN SELECT jsonb_agg(value ORDER BY ord) FROM jsonb_array_elements(rows_data) WITH ORDINALITY e(value,ord) GROUP BY (ord-1)/1000 LOOP PERFORM public.sync_stage(r,'upsert',row_data); END LOOP;
      result:=public.sync_finish(r,n);
      IF result->>'status' IS DISTINCT FROM 'applied' OR (result->>'inserted')::int<>0 OR (result->>'deleted')::int<>0 THEN RAISE EXCEPTION '257: NULL-key sweep %: %',item.table_name,result; END IF;
      RAISE NOTICE '257 real-data sweep %: %',item.table_name,result;
    END LOOP;
    PERFORM public.sync_register('sync_probe',ARRAY['k','grp'],'sweep',true,NULL);
    r:=public.sync_begin('sync_probe'); PERFORM public.sync_stage(r,'upsert','[{"k":"__257_null__","grp":null,"v":"first"}]'); result:=public.sync_finish(r,1,true);
    IF result->>'status' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION '257: NULL insertion: %',result; END IF;
    r:=public.sync_begin('sync_probe'); PERFORM public.sync_stage(r,'upsert','[{"k":"__257_null__","grp":null,"v":"second"}]'); result:=public.sync_finish(r,1);
    IF result->>'status' IS DISTINCT FROM 'applied' OR (result->>'inserted')::int<>0 OR (result->>'deleted')::int<>0 OR NOT EXISTS (SELECT 1 FROM public.sync_probe WHERE k='__257_null__' AND grp IS NULL AND v='second') THEN RAISE EXCEPTION '257: NULL matched update: %',result; END IF;
    r:=public.sync_begin('sync_probe'); rejected:=false;
    BEGIN PERFORM public.sync_stage(r,'upsert','[{"k":"__257_missing__"}]'); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
    IF NOT rejected THEN RAISE EXCEPTION '257: missing key accepted'; END IF;
    PERFORM public.sync_stage(r,'upsert','[{"k":"__257_null__","grp":null},{"k":"__257_null__","grp":null}]'); result:=public.sync_finish(r,2);
    IF result->>'status' IS DISTINCT FROM 'aborted' OR result->>'error' NOT LIKE '%duplicate keys%' THEN RAISE EXCEPTION '257: duplicate NULL keys: %',result; END IF;
    r:=public.sync_begin('sync_probe'); PERFORM public.sync_stage(r,'upsert','[{"k":"__257_null__","grp":null}]'); result:=public.sync_finish(r,2);
    IF result->>'status' IS DISTINCT FROM 'aborted' OR result->>'error' NOT LIKE '%master said 2%' THEN RAISE EXCEPTION '257: expected row count: %',result; END IF;
    r:=public.sync_begin('sync_probe'); result:=public.sync_finish(r,0);
    IF result->>'status' IS DISTINCT FROM 'aborted' OR result->>'error' NOT LIKE '%sweep a table to empty%' THEN RAISE EXCEPTION '257: empty sweep guard: %',result; END IF;
    INSERT INTO public.sync_probe(k,grp) SELECT '__257_guard_'||i,NULL FROM generate_series(1,6) i;
    r:=public.sync_begin('sync_probe'); PERFORM public.sync_stage(r,'upsert','[{"k":"__257_null__","grp":null}]'); result:=public.sync_finish(r,1);
    IF result->>'status' IS DISTINCT FROM 'aborted' OR result->>'error' NOT LIKE '%would delete 6 of 7 rows (limit 5)%' THEN RAISE EXCEPTION '257: 5 percent/minimum 5 guard: %',result; END IF;
    PERFORM public.sync_register('sync_probe',ARRAY['k'],'sweep',true,'{"grp":"allowed"}'); r:=public.sync_begin('sync_probe'); PERFORM public.sync_stage(r,'upsert','[{"k":"__257_scope__","grp":"outside"}]'); result:=public.sync_finish(r,1);
    IF result->>'status' IS DISTINCT FROM 'aborted' OR result->>'error' NOT LIKE '%outside the target scope%' THEN RAISE EXCEPTION '257: scope guard: %',result; END IF;
    RAISE EXCEPTION USING ERRCODE='Z0257', MESSAGE='rollback successful 257 regression writes';
  EXCEPTION WHEN SQLSTATE 'Z0257' THEN RAISE NOTICE '257 compatibility and publishing regression tests passed; all test writes rolled back'; END;
END $tests$;
