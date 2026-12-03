# 257 — `publish-table`: match NULL key columns; rename `report_method_rankings.method` to `method_name`

**Date:** 2026-12-03
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** `project_documentation/code_opus/SUPABASE_SYNC_DESIGN.md` §2.6 (the tables the
weekly publish holds back). Read from the mirror at `388a1d9`; the SQL below is
`drizzle/migrations/0005_publish_table.sql` (prompt 252) with the changes marked.

One migration and one page. **Do both tasks.** Change no other function, table, policy
or page.

## Why

Master publishes its tables through `publish-table` (252), matching rows by a natural
key. Three tables can't be published:

- `pattern_weather_effects` and `river_recommendation_lookup`: part of their natural key
  is NULL by design (NULL `month` / `water_type_id` means "all months" / "all water types",
  NULL `species` means "any"). 252 rejects a NULL key column, and its `tgt.k = src.k`
  match is never true for NULL. Master would delete and re-insert those rows on every run.
- `report_method_rankings`: the column is `method_name` on master and `method` here.
  Master's name wins (decided 2026-12-03); the one reader is `VenueDetail.tsx`.

## Task 1 — migration

New migration file. Run this SQL as is.

```sql
-- 257: sync_stage accepts a NULL key column (the key must still be present);
-- sync_finish matches a NULL-able key column NULL to NULL. Everything else is 252.
create or replace function public.sync_stage(p_run uuid, p_op text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_key text[]; v_n integer;
begin
  select t.key_columns into v_key from sync_runs r join sync_targets t using (table_name)
   where r.run_id = p_run and r.status = 'open';
  if v_key is null then raise exception 'sync_stage: run % is not open', p_run; end if;
  if p_op not in ('upsert', 'delete') then raise exception 'sync_stage: bad op %', p_op; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 1000 then
    raise exception 'sync_stage: rows must be a JSON array of 1-1000 objects';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) e(r)
              where jsonb_typeof(r) <> 'object'
                 or exists (select 1 from unnest(v_key) k where not (r ? k))) then
    raise exception 'sync_stage: every row must be an object carrying every key column %', v_key;
  end if;
  insert into sync_staging (run_id, op, row)
  select p_run, p_op, r from jsonb_array_elements(p_rows) e(r);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.sync_finish(
  p_run uuid, p_expected integer, p_allow_mass_delete boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t          sync_targets%rowtype;
  v_status   text;
  v_up       integer;
  v_del      integer;
  v_cols     text[];
  v_bad      text;
  v_nkeysets integer;
  v_n        bigint;
  v_current  bigint;
  v_to_del   bigint := 0;
  v_ins      bigint := 0;
  v_upd      bigint := 0;
  v_deleted  bigint := 0;
  v_limit    bigint;
  v_keyeq    text;    -- "tgt.k1 = src.k1 AND tgt.k2 IS NOT DISTINCT FROM src.k2 ..."
  v_keylist  text;    -- "k1, k2"
  v_setlist  text;    -- "c1 = src.c1, ..."
  v_collist  text;
  v_scope    text := 'true';
  v_src      text;
  k          text;
begin
  select r.status into v_status from sync_runs r where r.run_id = p_run for update;
  if v_status is distinct from 'open' then
    raise exception 'sync_finish: run % is not open (%)', p_run, v_status;
  end if;
  select tg.* into t from sync_runs r join sync_targets tg using (table_name) where r.run_id = p_run;

  begin  -- everything below rolls back as one unit on error
    select count(*) filter (where op = 'upsert'), count(*) filter (where op = 'delete')
      into v_up, v_del from sync_staging where run_id = p_run;
    if v_up <> coalesce(p_expected, -1) then
      raise exception 'staged % upsert rows, master said %', v_up, p_expected;
    end if;
    if t.mode = 'sweep' and v_del > 0 then
      raise exception 'sweep runs take no explicit deletes';
    end if;
    if t.mode = 'sweep' and v_up = 0 and not p_allow_mass_delete then
      raise exception 'refusing to sweep a table to empty';
    end if;

    -- Every upsert row must carry the same set of columns, all real and writable.
    select count(distinct (select array_agg(x order by x) from jsonb_object_keys(row) x))
      into v_nkeysets from sync_staging where run_id = p_run and op = 'upsert';
    if v_nkeysets > 1 then
      raise exception 'upsert rows do not all have the same columns';
    end if;
    select array_agg(x order by x) into v_cols
      from jsonb_object_keys((select row from sync_staging
                               where run_id = p_run and op = 'upsert' limit 1)) x;
    select string_agg(c, ', ') into v_bad from unnest(v_cols) c
     where not exists (select 1 from information_schema.columns ic
                        where ic.table_schema = 'public' and ic.table_name = t.table_name
                          and ic.column_name = c
                          and ic.is_generated = 'NEVER'
                          and coalesce(ic.identity_generation, '') <> 'ALWAYS');
    if v_bad is not null then
      raise exception 'columns not in %, or not writable: %', t.table_name, v_bad;
    end if;

    -- Duplicate keys among the staged rows would make the apply ambiguous.
    v_keylist := (select string_agg(format('%I', k2), ', ') from unnest(t.key_columns) k2);
    execute format(
      'select count(*) from (select %s from (select (jsonb_populate_record(null::public.%I, row)).* from sync_staging where run_id = $1 and op = ''upsert'') s group by %s having count(*) > 1) d',
      v_keylist, t.table_name, v_keylist) into v_n using p_run;
    if v_n > 0 then
      raise exception '% duplicate keys among staged rows', v_n;
    end if;
    -- A scoped (split) target may only receive rows inside its scope.
    if t.scope is not null then
      select count(*) into v_n from sync_staging s
       where s.run_id = p_run and s.op = 'upsert'
         and exists (select 1 from jsonb_each(t.scope) sc
                      where (s.row -> sc.key) is distinct from sc.value);
      if v_n > 0 then
        raise exception '% staged rows fall outside the target scope %', v_n, t.scope;
      end if;
    end if;

    execute format('lock table public.%I in share row exclusive mode', t.table_name);

    -- Prompt 257: a key column the table allows to be NULL matches NULL to NULL.
    -- Only those columns use IS NOT DISTINCT FROM: it cannot drive a hash join, and
    -- the NOT NULL keys of the big tables (fly_water_type_monthly, 37k rows) must.
    v_keyeq := (select string_agg(
                  case when c.is_nullable = 'YES'
                       then format('tgt.%1$I is not distinct from src.%1$I', k2)
                       else format('tgt.%1$I = src.%1$I', k2) end, ' and ')
                  from unnest(t.key_columns) k2
                  join information_schema.columns c
                    on c.table_schema = 'public' and c.table_name = t.table_name
                   and c.column_name = k2);
    if t.scope is not null then
      v_scope := (select string_agg(format('tgt.%I::text = %L', key, value #>> '{}'), ' and ')
                    from jsonb_each(t.scope));
    end if;
    v_src := format('(select (jsonb_populate_record(null::public.%I, row)).* from sync_staging where run_id = %L and op = %%L)',
                    t.table_name, p_run);

    execute format('select count(*) from public.%I tgt where %s', t.table_name, v_scope) into v_current;

    -- Rows that would be deleted.
    if t.mode = 'sweep' then
      execute format('select count(*) from public.%I tgt where %s and not exists (select 1 from %s src where %s)',
                     t.table_name, v_scope, format(v_src, 'upsert'), v_keyeq) into v_to_del;
    else
      execute format('select count(*) from public.%I tgt where %s and exists (select 1 from %s src where %s)',
                     t.table_name, v_scope, format(v_src, 'delete'), v_keyeq) into v_to_del;
    end if;

    -- Mass-delete guard: more than 5% of the scope (minimum 5 rows) needs an explicit override.
    v_limit := greatest(ceil(v_current * 0.05), 5);
    if t.allow_delete and v_to_del > v_limit and not p_allow_mass_delete then
      raise exception 'would delete % of % rows (limit %); rerun with allow_mass_delete if intended',
                      v_to_del, v_current, v_limit;
    end if;

    if v_up > 0 then
      -- Update existing rows (only the columns sent, never the key).
      v_setlist := (select string_agg(format('%1$I = src.%1$I', c), ', ')
                      from unnest(v_cols) c where c <> all (t.key_columns));
      if v_setlist is not null then
        execute format('update public.%I tgt set %s from %s src where %s and %s',
                       t.table_name, v_setlist, format(v_src, 'upsert'), v_keyeq, v_scope);
        get diagnostics v_upd = row_count;
      end if;

      -- Insert new rows.
      v_collist := (select string_agg(format('%I', c), ', ') from unnest(v_cols) c);
      execute format('insert into public.%I (%s) select %s from %s src where not exists (select 1 from public.%I tgt where %s)',
                     t.table_name, v_collist, v_collist, format(v_src, 'upsert'), t.table_name, v_keyeq);
      get diagnostics v_ins = row_count;
    end if;

    -- Delete.
    if t.allow_delete and v_to_del > 0 then
      if t.mode = 'sweep' then
        execute format('delete from public.%I tgt where %s and not exists (select 1 from %s src where %s)',
                       t.table_name, v_scope, format(v_src, 'upsert'), v_keyeq);
      else
        execute format('delete from public.%I tgt where %s and exists (select 1 from %s src where %s)',
                       t.table_name, v_scope, format(v_src, 'delete'), v_keyeq);
      end if;
      get diagnostics v_deleted = row_count;
    end if;

    update sync_runs set status = 'applied', finished_at = now(), expected_rows = p_expected,
           staged_upserts = v_up, staged_deletes = v_del, inserted = v_ins, updated = v_upd,
           deleted = v_deleted, would_delete = case when t.allow_delete then null else v_to_del end
     where run_id = p_run;
    delete from sync_staging where run_id = p_run;
  exception when others then
    update sync_runs set status = 'aborted', finished_at = now(), expected_rows = p_expected,
           staged_upserts = v_up, staged_deletes = v_del, error = sqlerrm
     where run_id = p_run;
    delete from sync_staging where run_id = p_run;
    return jsonb_build_object('status', 'aborted', 'error', sqlerrm);
  end;

  return jsonb_build_object('status', 'applied', 'inserted', v_ins, 'updated', v_upd,
                            'deleted', v_deleted,
                            'would_delete', case when t.allow_delete then null else v_to_del end,
                            'rows_in_scope_before', v_current);
end $$;

-- report_method_rankings: master's column name.
alter table public.report_method_rankings rename column method to method_name;
update public.sync_targets
   set key_columns = array_replace(key_columns, 'method', 'method_name')
 where table_name = 'report_method_rankings';

notify pgrst, 'reload schema';
```

`create or replace` keeps the grants from 252 (service_role only). Do not re-grant.
If the platform rejects any statement, **stop and report the exact error**. Do not
rewrite the SQL to get it through.

## Task 2 — `src/pages/VenueDetail.tsx`

In the "Top methods" query, select `method_name` instead of `method`:

```ts
        .from('report_method_rankings')
        .select('method_name, mention_count')
```

and in the `weighted` mapping use `name: m.method_name as string,` (was `m.method`).
Nothing else on the page changes.

## Reply checklist (fill in every line)

- [ ] Migration filename; applied without edits (or the exact error if not)
- [ ] `sync_stage` and `sync_finish` replaced; anon and authenticated still cannot execute them
- [ ] `report_method_rankings` has `method_name` and no `method`; its primary key is
      `(venue_name, month, method_name)`
- [ ] `VenueDetail.tsx`: the two lines changed, nothing else
- [ ] `types.ts` regenerated
- [ ] No other function, table, policy or page changed
- [ ] Response log written to `lovable instructions/responses/257_response.md` (protocol 128)

---

## Verify (master side, after the reply — don't trust the apply log)

1. Pull `ink-weaver-hub`; the migration matches this prompt (diff it against the SQL block).
2. Anon `GET /rest/v1/report_method_rankings?select=method_name&limit=1` → 200;
   `select=method` → 400.
3. Set `NULL_SAFE_KEYS = True` in `Database/sync/publish_table.py`, then
   `python Database/sync/publish_table.py pattern_weather_effects river_recommendation_lookup`.
   Both are level with master today, so the server must report **inserted 0, deleted 0**.
   Under 252's `=` match the NULL-keyed rows would count as new and missing, and the
   mass-delete guard would abort the run.
4. `python Database/sync/publish_table.py report_method_rankings --dry-run`, then publish it.
5. `python Database/_smoke_publish_table.py` still passes (252's rules on `sync_probe`).
6. Signed in as a test account, open a venue page with method rankings: the "methods"
   list still shows. (UI: I can't confirm it renders; check the REST row shape instead.)
7. Remove the `method_name → method` rename from `Database/sync/push_new_tables.py`
   `COLUMN_RENAMES` (the legacy push would otherwise send a column that no longer exists).
