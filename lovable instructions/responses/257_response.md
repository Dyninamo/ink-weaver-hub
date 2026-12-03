# Lovable response — Prompt 257

**Prompt file:** `lovable instructions/257_2026-12-03_PUBLISH_TABLE_NULL_KEYS_METHOD_NAME.md`
**Applied:** 2026-12-03T09:58:51.543869+00:00
**Status:** applied

## Pre-flight check

Original exact SQL was rejected before applying any statements on 2026-12-03:

```text
The migration was not applied: the SQL contained breaking schema changes for the deployed app, which still queries the current schema.
Violations:
- [renaming-column at line 196] Renaming a column may break existing clients.
```

This follow-up explicitly authorizes a backward-compatible alternative. Live schema before this change: `method text NOT NULL`, primary key `(venue_name, month, method)`, no method alias trigger; 794 rankings. None of the three held-back tables was registered as a sync target. Real NULL-key rows: 266 pattern weather rows and 657 river recommendation rows.

## Changes applied

- `drizzle/migrations/0008_sync_null_keys_method_name_compatible.sql`: additive method column/backfill, bidirectional synchronization trigger, equality constraint, canonical unique key, legacy-column deprecation comment, NULL-safe sync matching and staged alias normalization.
- `drizzle/migrations/0009_method_name_required_compatibility_checks.sql`: after verifying the backfill and write trigger, require `method_name`; run rollback-isolated database regression checks.
- `src/pages/VenueDetail.tsx`: only the two requested lines changed, reading and mapping `method_name`.
- `src/integrations/supabase/types.ts`: automatically regenerated after both migrations.
- `supabase/tests/257_publish_compatibility.sql`: saved executable database regression suite, identical to the successful migration's test block. Run via privileged Lovable migration tooling; all test writes roll back.
- `AGENTS.md`: record compatibility and regression-test architecture.
- `roadmap.md`: mark this follow-up completed; unrelated 258 NRW verification remains unchanged.
- `src/services/eventLogger.ts`: two configuration reads changed from `(import.meta as any).env` to `import.meta.env`. The local server left the former unexpanded, causing a blank page before any venue request. This necessary verification unblock changes no event-logging behavior or credentials.

### Backward-compatible approach

1. **Do not rename or remove `method`.** Existing readers, cached deployed clients, legacy pushes and `ON CONFLICT (venue_name, month, method)` continue working.
2. Add ordinary writable `method_name`, copy every old value, and synchronize both directions before inserts/updates. An old-name insert fills the new name; a new-name insert fills the old name. Changing only one alias updates the other. Conflicting values are rejected, not silently chosen.
3. Retain the existing primary key. Add `UNIQUE (venue_name, month, method_name)` for canonical conflict targets. Both columns are NOT NULL after backfill; a constraint prevents divergence. A generated alias would not work here because the publisher must write `method_name`.
4. Normalize either alias in `sync_stage` **before** checking key presence, so all four combinations of old/new registered key and old/new payload work, including tombstones. Mixed alias spelling across batches normalizes to the same column set. If both names are supplied they must agree.
5. Accept an explicitly present JSON NULL key, but reject a missing key. `sync_finish` uses `IS NOT DISTINCT FROM` only for nullable key columns; NOT NULL keys retain `=` for hash-join performance. Non-null table constraints still reject NULL where not allowed.
6. Leave endpoint signatures, response shapes, authentication, service-role execution grants, scope rules, row-count checks, duplicate-key checks and mass-delete guards unchanged. No endpoint redeployment is required: the already-deployed endpoint calls the replaced database functions.

### Intentional differences from the original checklist

- Two additive migrations, not a destructive rename; the original prompt file remains unchanged.
- Both column names exist and both REST reads return 200. **Do not expect `select=method` to return 400.** That would contradict backward compatibility.
- Primary key remains `(venue_name, month, method)`; a canonical UNIQUE key is added instead.
- One extra trigger helper is necessary to preserve old and new direct writers. No other tables or policies were changed.
- Existing method target registrations would be moved to `method_name`; none existed here, so the update affected no rows. Old registrations remain supported on later calls.

### SQL applied verbatim

#### 0008

```sql
-- Prompt 257, backward-compatible replacement authorized 2026-12-03.
ALTER TABLE public.report_method_rankings ADD COLUMN method_name text;
UPDATE public.report_method_rankings SET method_name = method WHERE method_name IS NULL;

CREATE FUNCTION public.sync_report_method_aliases() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.method IS DISTINCT FROM OLD.method AND NEW.method_name IS NOT DISTINCT FROM OLD.method_name THEN
      NEW.method_name := NEW.method;
    ELSIF NEW.method_name IS DISTINCT FROM OLD.method_name AND NEW.method IS NOT DISTINCT FROM OLD.method THEN
      NEW.method := NEW.method_name;
    END IF;
  ELSE
    NEW.method := coalesce(NEW.method, NEW.method_name);
    NEW.method_name := coalesce(NEW.method_name, NEW.method);
  END IF;
  IF NEW.method IS NULL OR NEW.method_name IS NULL OR NEW.method IS DISTINCT FROM NEW.method_name THEN
    RAISE EXCEPTION 'report_method_rankings: method and method_name must be non-null and equal';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_report_method_aliases() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_report_method_aliases() TO service_role;
CREATE TRIGGER report_method_rankings_sync_aliases
BEFORE INSERT OR UPDATE ON public.report_method_rankings
FOR EACH ROW EXECUTE FUNCTION public.sync_report_method_aliases();
ALTER TABLE public.report_method_rankings
  ADD CONSTRAINT report_method_rankings_aliases_equal CHECK (method_name IS NOT DISTINCT FROM method),
  ADD CONSTRAINT report_method_rankings_method_name_key UNIQUE (venue_name, month, method_name);
COMMENT ON COLUMN public.report_method_rankings.method IS 'DEPRECATED: replaced by method_name for new clients; retained as a synchronized read/write compatibility alias and legacy primary key.';
COMMENT ON COLUMN public.report_method_rankings.method_name IS 'Canonical method name; synchronized with the legacy method column by report_method_rankings_sync_aliases.';

CREATE OR REPLACE FUNCTION public.sync_stage(p_run uuid, p_op text, p_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key text[]; v_n integer; v_table text;
BEGIN
  SELECT t.key_columns, t.table_name INTO v_key, v_table FROM sync_runs r JOIN sync_targets t USING (table_name)
   WHERE r.run_id = p_run AND r.status = 'open';
  IF v_key IS NULL THEN RAISE EXCEPTION 'sync_stage: run % is not open', p_run; END IF;
  IF p_op NOT IN ('upsert', 'delete') THEN RAISE EXCEPTION 'sync_stage: bad op %', p_op; END IF;
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 OR jsonb_array_length(p_rows) > 1000 THEN
    RAISE EXCEPTION 'sync_stage: rows must be a JSON array of 1-1000 objects';
  END IF;
  -- Both names are populated before checking the registered key, so old and new
  -- registrations/payloads work without changing sync_register or the endpoint.
  IF v_table = 'report_method_rankings' THEN
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) e(r)
      WHERE jsonb_typeof(r) = 'object' AND r ? 'method' AND r ? 'method_name'
        AND (r -> 'method') IS DISTINCT FROM (r -> 'method_name')) THEN
      RAISE EXCEPTION 'sync_stage: conflicting method and method_name';
    END IF;
    SELECT jsonb_agg(CASE
      WHEN jsonb_typeof(r) = 'object' AND (r ? 'method' OR r ? 'method_name')
      THEN r || jsonb_build_object('method', coalesce(r -> 'method_name', r -> 'method'),
                                   'method_name', coalesce(r -> 'method_name', r -> 'method'))
      ELSE r END ORDER BY ord) INTO p_rows
      FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(r, ord);
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) e(r)
              WHERE jsonb_typeof(r) <> 'object'
                 OR EXISTS (SELECT 1 FROM unnest(v_key) k WHERE NOT (r ? k))) THEN
    RAISE EXCEPTION 'sync_stage: every row must be an object carrying every key column %', v_key;
  END IF;
  INSERT INTO sync_staging (run_id, op, row)
  SELECT p_run, p_op, r FROM jsonb_array_elements(p_rows) e(r);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION public.sync_finish(
  p_run uuid, p_expected integer, p_allow_mass_delete boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t sync_targets%rowtype;
  v_status text;
  v_up integer;
  v_del integer;
  v_cols text[];
  v_bad text;
  v_nkeysets integer;
  v_n bigint;
  v_current bigint;
  v_to_del bigint := 0;
  v_ins bigint := 0;
  v_upd bigint := 0;
  v_deleted bigint := 0;
  v_limit bigint;
  v_keyeq text;
  v_keylist text;
  v_setlist text;
  v_collist text;
  v_scope text := 'true';
  v_src text;
  k text;
BEGIN
  SELECT r.status INTO v_status FROM sync_runs r WHERE r.run_id = p_run FOR UPDATE;
  IF v_status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'sync_finish: run % is not open (%)', p_run, v_status;
  END IF;
  SELECT tg.* INTO t FROM sync_runs r JOIN sync_targets tg USING (table_name) WHERE r.run_id = p_run;
  BEGIN
    SELECT count(*) FILTER (WHERE op = 'upsert'), count(*) FILTER (WHERE op = 'delete')
      INTO v_up, v_del FROM sync_staging WHERE run_id = p_run;
    IF v_up <> coalesce(p_expected, -1) THEN
      RAISE EXCEPTION 'staged % upsert rows, master said %', v_up, p_expected;
    END IF;
    IF t.mode = 'sweep' AND v_del > 0 THEN RAISE EXCEPTION 'sweep runs take no explicit deletes'; END IF;
    IF t.mode = 'sweep' AND v_up = 0 AND NOT p_allow_mass_delete THEN
      RAISE EXCEPTION 'refusing to sweep a table to empty';
    END IF;
    SELECT count(DISTINCT (SELECT array_agg(x ORDER BY x) FROM jsonb_object_keys(row) x))
      INTO v_nkeysets FROM sync_staging WHERE run_id = p_run AND op = 'upsert';
    IF v_nkeysets > 1 THEN RAISE EXCEPTION 'upsert rows do not all have the same columns'; END IF;
    SELECT array_agg(x ORDER BY x) INTO v_cols
      FROM jsonb_object_keys((SELECT row FROM sync_staging WHERE run_id = p_run AND op = 'upsert' LIMIT 1)) x;
    SELECT string_agg(c, ', ') INTO v_bad FROM unnest(v_cols) c
      WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns ic
        WHERE ic.table_schema = 'public' AND ic.table_name = t.table_name AND ic.column_name = c
          AND ic.is_generated = 'NEVER' AND coalesce(ic.identity_generation, '') <> 'ALWAYS');
    IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'columns not in %, or not writable: %', t.table_name, v_bad; END IF;
    v_keylist := (SELECT string_agg(format('%I', k2), ', ') FROM unnest(t.key_columns) k2);
    EXECUTE format(
      'select count(*) from (select %s from (select (jsonb_populate_record(null::public.%I, row)).* from sync_staging where run_id = $1 and op = ''upsert'') s group by %s having count(*) > 1) d',
      v_keylist, t.table_name, v_keylist) INTO v_n USING p_run;
    IF v_n > 0 THEN RAISE EXCEPTION '% duplicate keys among staged rows', v_n; END IF;
    IF t.scope IS NOT NULL THEN
      SELECT count(*) INTO v_n FROM sync_staging s
        WHERE s.run_id = p_run AND s.op = 'upsert'
          AND EXISTS (SELECT 1 FROM jsonb_each(t.scope) sc WHERE (s.row -> sc.key) IS DISTINCT FROM sc.value);
      IF v_n > 0 THEN RAISE EXCEPTION '% staged rows fall outside the target scope %', v_n, t.scope; END IF;
    END IF;
    EXECUTE format('lock table public.%I in share row exclusive mode', t.table_name);
    -- NULL-safe only on nullable columns: retain hash-join equality for large NOT NULL keys.
    v_keyeq := (SELECT string_agg(
      CASE WHEN c.is_nullable = 'YES' THEN format('tgt.%1$I is not distinct from src.%1$I', k2)
           ELSE format('tgt.%1$I = src.%1$I', k2) END, ' and ')
      FROM unnest(t.key_columns) k2 JOIN information_schema.columns c
        ON c.table_schema = 'public' AND c.table_name = t.table_name AND c.column_name = k2);
    IF t.scope IS NOT NULL THEN
      v_scope := (SELECT string_agg(format('tgt.%I::text = %L', key, value #>> '{}'), ' and ') FROM jsonb_each(t.scope));
    END IF;
    v_src := format('(select (jsonb_populate_record(null::public.%I, row)).* from sync_staging where run_id = %L and op = %%L)', t.table_name, p_run);
    EXECUTE format('select count(*) from public.%I tgt where %s', t.table_name, v_scope) INTO v_current;
    IF t.mode = 'sweep' THEN
      EXECUTE format('select count(*) from public.%I tgt where %s and not exists (select 1 from %s src where %s)',
        t.table_name, v_scope, format(v_src, 'upsert'), v_keyeq) INTO v_to_del;
    ELSE
      EXECUTE format('select count(*) from public.%I tgt where %s and exists (select 1 from %s src where %s)',
        t.table_name, v_scope, format(v_src, 'delete'), v_keyeq) INTO v_to_del;
    END IF;
    v_limit := greatest(ceil(v_current * 0.05), 5);
    IF t.allow_delete AND v_to_del > v_limit AND NOT p_allow_mass_delete THEN
      RAISE EXCEPTION 'would delete % of % rows (limit %); rerun with allow_mass_delete if intended', v_to_del, v_current, v_limit;
    END IF;
    IF v_up > 0 THEN
      v_setlist := (SELECT string_agg(format('%1$I = src.%1$I', c), ', ') FROM unnest(v_cols) c WHERE c <> ALL(t.key_columns));
      IF v_setlist IS NOT NULL THEN
        EXECUTE format('update public.%I tgt set %s from %s src where %s and %s',
          t.table_name, v_setlist, format(v_src, 'upsert'), v_keyeq, v_scope);
        GET DIAGNOSTICS v_upd = ROW_COUNT;
      END IF;
      v_collist := (SELECT string_agg(format('%I', c), ', ') FROM unnest(v_cols) c);
      EXECUTE format('insert into public.%I (%s) select %s from %s src where not exists (select 1 from public.%I tgt where %s)',
        t.table_name, v_collist, v_collist, format(v_src, 'upsert'), t.table_name, v_keyeq);
      GET DIAGNOSTICS v_ins = ROW_COUNT;
    END IF;
    IF t.allow_delete AND v_to_del > 0 THEN
      IF t.mode = 'sweep' THEN
        EXECUTE format('delete from public.%I tgt where %s and not exists (select 1 from %s src where %s)',
          t.table_name, v_scope, format(v_src, 'upsert'), v_keyeq);
      ELSE
        EXECUTE format('delete from public.%I tgt where %s and exists (select 1 from %s src where %s)',
          t.table_name, v_scope, format(v_src, 'delete'), v_keyeq);
      END IF;
      GET DIAGNOSTICS v_deleted = ROW_COUNT;
    END IF;
    UPDATE sync_runs SET status = 'applied', finished_at = now(), expected_rows = p_expected,
      staged_upserts = v_up, staged_deletes = v_del, inserted = v_ins, updated = v_upd,
      deleted = v_deleted, would_delete = CASE WHEN t.allow_delete THEN NULL ELSE v_to_del END WHERE run_id = p_run;
    DELETE FROM sync_staging WHERE run_id = p_run;
  EXCEPTION WHEN OTHERS THEN
    UPDATE sync_runs SET status = 'aborted', finished_at = now(), expected_rows = p_expected,
      staged_upserts = v_up, staged_deletes = v_del, error = sqlerrm WHERE run_id = p_run;
    DELETE FROM sync_staging WHERE run_id = p_run;
    RETURN jsonb_build_object('status', 'aborted', 'error', sqlerrm);
  END;
  RETURN jsonb_build_object('status', 'applied', 'inserted', v_ins, 'updated', v_upd,
    'deleted', v_deleted, 'would_delete', CASE WHEN t.allow_delete THEN NULL ELSE v_to_del END, 'rows_in_scope_before', v_current);
END $$;
UPDATE public.sync_targets SET key_columns = array_replace(key_columns, 'method', 'method_name')
 WHERE table_name = 'report_method_rankings';
NOTIFY pgrst, 'reload schema';
```

#### 0009

```sql
ALTER TABLE public.report_method_rankings ALTER COLUMN method_name SET NOT NULL;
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
NOTIFY pgrst, 'reload schema';
```

## Errors / warnings

- The first regression migration attempt was rolled back entirely: `257 test: NULL-key sweep pattern_weather_effects: {"error": "columns not in pattern_weather_effects, or not writable: pattern_id", "status": "aborted"}`. The test fixture incorrectly included an identity-always column. Corrected the fixture to exclude generated/identity-always columns, exactly as the publisher must; production functions were not relaxed.
- Initial browser checks hit `Cannot read properties of undefined (reading 'VITE_SUPABASE_URL')` in `eventLogger.ts`; corrected the two configuration reads described above. Retried successfully, no page runtime errors.
- Pre-existing preview telemetry records a service-worker `/sw.js` 404; no PWA changes made.
- Latest harness build: `build OK` (2026-12-03T09:57:51Z).
- PostgreSQL identity sequence counters may advance during rollback-isolated tests; data, registrations and run records do not persist.

## Verification ran

### Database regression suite — passed in live database, rolled back test writes

- Backfill matches all 794 rows.
- Legacy direct insert and primary-key conflict upsert.
- Old-name and new-name direct updates synchronize correctly.
- New-name insert and canonical conflict target accepted.
- Conflicting direct aliases rejected.
- All four key-registration/payload-name combinations publish and read back equal aliases.
- Conflicting staged aliases rejected; legacy-name tombstone works with canonical registration.
- Whole-table current-content sweeps for `pattern_weather_effects` and `river_recommendation_lookup`: **inserted 0, deleted 0**, status applied. Tested natural keys were `(variable, condition_value, water_type_id, month)` and `(scope, scope_id, month, temp_band, species)`. Their stored current data have no duplicates under these keys. This is a server-side real-data test, not a master-to-cloud publish.
- NULL-key insertion then update matches the same `sync_probe` row, inserted 0/deleted 0 on the second run.
- Missing keys rejected; duplicate NULL keys abort; expected-row mismatch aborts; empty sweep refused; deletion of 6 of 7 rows trips minimum-5 guard; out-of-scope row aborts.
- Post-test readback: 794 rankings, 0 mismatches, 0 test rankings, empty `sync_probe`, no test target registrations persisted.
- `anon`/`authenticated` execute privileges on `sync_stage` and `sync_finish`: false. `service_role`: true. Existing primary key and new unique/equality constraints confirmed from live catalog.

### Browser / app — passed

- Restored your preview session and confirmed the account on Settings before testing the venue.
- `/venue/SWF-0040` (Bank House Fly Fishery): rankings HTTP 200, 5 canonical-name rows; Top methods visibly rendered bung (3), static (3), floating line (2), hang (1), intermediate (1).
- Anonymous REST `select=method` and `select=method_name`: both HTTP 200 with expected row shape.
- Browser runtime errors after unblock: none.
- App tests: 3 files, all 16 tests passed (`bun run test --maxWorkers=2`).

### Original master-side Verify 1–7

1. Migrations are committed for review; intentionally do **not** match the destructive original SQL. Review the additive changes above.
2. Both REST contracts verified 200; expected legacy 400 intentionally replaced by 200.
3. NULL-safe server behavior verified on current data. External master command not run; master can now enable `NULL_SAFE_KEYS = True` and publish both tables.
4. Method ranking compatibility verified transactionally; the external master dry-run/publish command was not run.
5. Core publishing rules regression-tested; external `Database/_smoke_publish_table.py` not available here and not run.
6. Signed-in venue methods list verified visibly and through the real response.
7. External `push_new_tables.py` not edited. Removing its rename is now optional: legacy `method` and canonical `method_name` both work. Update master when convenient; no coordinated deployment needed.

## Follow-up options I offered

- Run the master-side commands above against the new server behavior and compare publish counts.
- Prefer `method_name` in new code; keep legacy compatibility until all consumers are intentionally retired in a separate authorized change.

## Anything else Claude Code should know

No backward-incompatible permission change is required. The backend changes are live; the frontend update is saved and verified in preview but this turn does not publish the website. Do not remove the compatibility trigger, old column or primary key as part of master cleanup. The original stop-on-rejection instruction was honored in the previous attempt; this follow-up is the authorization for the revised SQL.
