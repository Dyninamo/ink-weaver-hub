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