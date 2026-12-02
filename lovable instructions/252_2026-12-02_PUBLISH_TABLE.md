# 252 — `publish-table`: one safe way for master to publish a table, deletes included

**Date:** 2026-12-02
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** `project_documentation/code_opus/SUPABASE_SYNC_DESIGN.md` §2.2 (step 3).
Read from the mirror at `aa88baf`.

New things only: one migration, one new edge function. **Change no existing function,
table, policy or page.** `admin-upsert` and the `upload-*` functions stay exactly as
they are; master moves to the new path table by table later, and they are retired in a
separate prompt.

## Why

Master publishes about 60 tables to Supabase, and there is no safe way to remove a row:

- `admin-upsert` `delete_ids` deletes by Supabase `id`. 14 allowlisted tables have no `id`
  column, so for them nothing can be deleted at all.
- Every other path (`delete_where_not_null`, `upload-taxonomy clear_first`,
  `upload-reference-data mode=replace`, `upload-analysis clear_first`) **empties the table,
  then refills it in batches.** The app sees a half-empty table during every push, and a
  failure part-way leaves it half-empty.

Result: merged venues never left Supabase (918 venues there, 867 on master), and three
ranking/calendar tables are thousands of rows behind because nobody dares run the full
replace.

## The design in one paragraph

Master sends a table's rows in batches into one shared **staging** table, tagged with a
run id. Nothing in the real table changes while batches arrive. Then one `finish` call
runs a single Postgres function that, **in one transaction**: checks the staged row count
equals what master said it sent, refuses an unexpectedly large delete, then updates
changed rows, inserts new rows and (in sweep mode) deletes rows master no longer has,
matching rows by their **natural key** (e.g. `venue_id`, or
`venue_name + month + fly_name`), never by Supabase `id`. If anything fails, the
transaction rolls back and the table is exactly as it was. Which tables may be published,
with which key, is registered by master from its ownership manifest
(`config/supabase_tables.yaml`).

Two modes:
- **sweep**: the batches are the complete table (or the complete scope, see `scope`). Rows
  not sent are deleted.
- **tombstone**: for big incremental tables (`weather_daily`, `reports_enriched`,
  `youtube_atoms`). The batches are new/changed rows plus explicit deletes by key; nothing
  else is touched.

---

## Task 1 — migration

Create `drizzle/migrations/<next>_publish_table.sql` with exactly this SQL.

```sql
-- Prompt 252. Master-side publishing: registered targets, staged runs, one
-- transactional apply. Service role only: no policies, functions revoked from
-- anon/authenticated.

create table if not exists public.sync_targets (
  table_name    text primary key,
  key_columns   text[] not null check (cardinality(key_columns) between 1 and 6),
  mode          text not null check (mode in ('sweep', 'tombstone')),
  allow_delete  boolean not null default true,   -- false: upsert only, report what a sweep would delete
  scope         jsonb,                           -- optional {column: value} equality filter (split tables)
  registered_at timestamptz not null default now()
);

create table if not exists public.sync_runs (
  run_id         uuid primary key default gen_random_uuid(),
  table_name     text not null references public.sync_targets(table_name),
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null default 'open' check (status in ('open', 'applied', 'aborted')),
  expected_rows  integer,
  staged_upserts integer,
  staged_deletes integer,
  inserted       integer,
  updated        integer,
  deleted        integer,
  would_delete   integer,
  error          text
);
create index if not exists sync_runs_table_started on public.sync_runs (table_name, started_at desc);

create table if not exists public.sync_staging (
  run_id uuid   not null references public.sync_runs(run_id) on delete cascade,
  seq    bigint generated always as identity,
  op     text   not null check (op in ('upsert', 'delete')),
  row    jsonb  not null,
  primary key (run_id, seq)
);

alter table public.sync_targets enable row level security;
alter table public.sync_runs    enable row level security;
alter table public.sync_staging enable row level security;
-- no policies: service role only
grant all on public.sync_targets, public.sync_runs, public.sync_staging to service_role;

-- Register (or update) a publish target. Validates that the table and the key
-- columns exist, and that no key column is a generated/identity-always column.
create or replace function public.sync_register(
  p_table text, p_key text[], p_mode text, p_allow_delete boolean, p_scope jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare v_missing text; v_bad text;
begin
  if not exists (select 1 from information_schema.tables
                 where table_schema = 'public' and table_name = p_table and table_type = 'BASE TABLE') then
    raise exception 'sync_register: % is not a public base table', p_table;
  end if;
  if p_table in ('sync_targets', 'sync_runs', 'sync_staging') then
    raise exception 'sync_register: % cannot be a target', p_table;
  end if;
  select string_agg(k, ', ') into v_missing from unnest(p_key) k
   where not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = p_table and column_name = k);
  if v_missing is not null then
    raise exception 'sync_register: % has no column(s) %', p_table, v_missing;
  end if;
  if p_scope is not null then
    select string_agg(k, ', ') into v_missing from jsonb_object_keys(p_scope) k
     where not exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = p_table and column_name = k);
    if v_missing is not null then
      raise exception 'sync_register: scope column(s) % not in %', v_missing, p_table;
    end if;
  end if;
  insert into sync_targets (table_name, key_columns, mode, allow_delete, scope)
  values (p_table, p_key, p_mode, coalesce(p_allow_delete, true), p_scope)
  on conflict (table_name) do update
    set key_columns = excluded.key_columns, mode = excluded.mode,
        allow_delete = excluded.allow_delete, scope = excluded.scope, registered_at = now();
end $$;

-- Open a run. Any older open run for the same table is aborted (a crashed push).
create or replace function public.sync_begin(p_table text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_run uuid;
begin
  if not exists (select 1 from sync_targets where table_name = p_table) then
    raise exception 'sync_begin: % is not a registered target', p_table;
  end if;
  update sync_runs set status = 'aborted', finished_at = now(),
         error = 'superseded by a newer run'
   where table_name = p_table and status = 'open';
  delete from sync_staging s using sync_runs r
   where s.run_id = r.run_id and r.table_name = p_table and r.status = 'aborted';
  insert into sync_runs (table_name) values (p_table) returning run_id into v_run;
  return v_run;
end $$;

-- Stage one batch (a JSON array of row objects). Each row must carry every key
-- column, non-null. Rows are not checked against the table until finish.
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
                 or exists (select 1 from unnest(v_key) k where (r ->> k) is null)) then
    raise exception 'sync_stage: every row must be an object with non-null key columns %', v_key;
  end if;
  insert into sync_staging (run_id, op, row)
  select p_run, p_op, r from jsonb_array_elements(p_rows) e(r);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Apply a run in one transaction. Returns a JSON summary. On any failure the
-- target table is untouched and the run is marked aborted with the reason.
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
  v_keyeq    text;    -- "tgt.k1 = src.k1 AND ..."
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

    v_keyeq := (select string_agg(format('tgt.%1$I = src.%1$I', k2), ' and ') from unnest(t.key_columns) k2);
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

revoke all on function public.sync_register(text, text[], text, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.sync_begin(text)                                   from public, anon, authenticated;
revoke all on function public.sync_stage(uuid, text, jsonb)                      from public, anon, authenticated;
revoke all on function public.sync_finish(uuid, integer, boolean)                from public, anon, authenticated;
grant execute on function public.sync_register(text, text[], text, boolean, jsonb) to service_role;
grant execute on function public.sync_begin(text)                                   to service_role;
grant execute on function public.sync_stage(uuid, text, jsonb)                      to service_role;
grant execute on function public.sync_finish(uuid, integer, boolean)                to service_role;

notify pgrst, 'reload schema';
```

If the platform rejects any statement, **stop and report the exact error**. Do not
rewrite the SQL to get it through: the abort-and-roll-back behaviour of `sync_finish`
depends on the `begin … exception … end` block exactly as written.

## Task 2 — edge function `publish-table`

New folder `supabase/functions/publish-table/index.ts`. Add
`[functions.publish-table] verify_jwt = false` to `supabase/config.toml` (the gate is in
code, as for every admin function).

- **Gate:** `requireAdmin(req)` from `../_shared/admin_auth.ts` is the first thing after
  `OPTIONS`, before the body is read. On failure return its status and
  `{ "error": auth.error }`. No other path.
- **Client:** a service-role client from `requireEnv("SUPABASE_URL")` /
  `requireEnv("SUPABASE_SERVICE_ROLE_KEY")`, no fallbacks.
- **Body:** JSON `{ "action": ..., ... }`. Reject anything else with 400.
- **Body size:** reject a request whose `content-length` exceeds 8 MB with 413.

| `action` | Fields | Does | Returns |
|---|---|---|---|
| `register` | `table`, `key` (string array), `mode` (`sweep`/`tombstone`), `allow_delete` (bool), `scope` (object or null) | `rpc("sync_register", …)` | `{ "registered": table }` |
| `begin` | `table` | `rpc("sync_begin", { p_table })` | `{ "run_id": … }` |
| `stage` | `run_id`, `op` (`upsert`/`delete`), `rows` (array, 1–1000) | `rpc("sync_stage", …)` | `{ "staged": n }` |
| `finish` | `run_id`, `expected` (integer ≥ 0), `allow_mass_delete` (bool, default false) | `rpc("sync_finish", …)` | the function's JSON as is |
| `status` | `table` | `select * from sync_runs where table_name = … order by started_at desc limit 5` | `{ "runs": [...] }` |

- Validate field types before calling the RPC (`table` matches `^[a-z_][a-z0-9_]*$`,
  `run_id` is a UUID, `rows` is an array of 1–1000 objects). 400 on a bad field.
- **Errors:** an RPC error → 422 `{ "error": "<the Postgres message>" }`. These messages
  name tables, columns and counts, never row values, and the caller is an admin. Any other
  failure → 500 `{ "error": "publish failed" }`, detail in `console.error`.
- `finish` returning `{"status":"aborted",…}` is **not** an HTTP error: return it with 200,
  so master can read the reason.
- No `.catch(() => null)`, no empty `catch {}`.

## Reply checklist (fill in every line)

- [ ] Migration filename; applied without edits (or the exact error if not)
- [ ] `sync_targets`, `sync_runs`, `sync_staging` exist with RLS on and no policies
- [ ] The four functions exist; anon and authenticated cannot execute them
- [ ] `publish-table` deployed; `requireAdmin` first; `verify_jwt = false` in `config.toml`
- [ ] Probes run: no creds → 401; anon key → 401; wrong `X-Admin-Secret` → 401
- [ ] No other function, table, policy or page changed
- [ ] Response log written to `lovable instructions/responses/252_response.md` (protocol 128)

---

## Verify (master side, after the reply — don't trust the apply log)

1. Pull `ink-weaver-hub`; the migration matches this prompt verbatim (diff it); grep
   `requireAdmin` before `req.json()` in `publish-table/index.ts`.
2. Auth: no creds / anon / wrong secret → 401. Anon `rpc/sync_begin`, `rpc/sync_finish` → 401/403.
   Anon read of `sync_runs` / `sync_staging` → no rows.
3. **Behaviour, on a throwaway table** (master creates nothing on Supabase; ask Lovable
   in a follow-up for a `sync_probe(k text primary key, v text, grp text)` table if none
   is suitable, then drop it):
   - sweep 3 rows → inserted 3; re-sweep 2 of them with one value changed →
     updated 2, deleted 1.
   - `expected` wrong by one → `aborted`, table unchanged.
   - rows with different column sets → `aborted`.
   - a sweep that would delete 6 of 10 rows → `aborted` (mass-delete guard); same with
     `allow_mass_delete: true` → applied.
   - sweep with 0 rows → `aborted` ("refusing to sweep a table to empty").
   - a target registered `allow_delete: false` → missing rows reported in `would_delete`,
     nothing deleted.
   - `scope {"grp":"a"}` → rows with `grp = 'b'` never touched.
   - tombstone: upsert 1 + delete 1 by key → inserted 1, deleted 1, others untouched.
   - kill a run after `stage` (never `finish`), `begin` again → the old run is `aborted`
     ("superseded") and its staging rows are gone.
4. First real tables (master side, after 3 passes): the three stale ones,
   `report_condition_fly_rankings`, `report_seasonal_fly_rankings`,
   `species_hatch_calendar`, each as a sweep. Then the `venue_station_map` clean-up
   (design §3.1) with `scope` on the master-owned rows.

## Context

- Master client and registration from the manifest
  (`config/supabase_tables.yaml`: `owner: master` entries → `register`) are built on the
  master side after this is live: `Database/sync/publish_table.py`.
- `venues_new` will be registered with `allow_delete: false`: venues are only removed
  through `merge_venue` / `retire_venue` (prompt 253), which re-point the user data that
  references them first.
- **Tested before sending.** The SQL in Task 1, extracted verbatim from this file, was
  run on PostgreSQL 16 (PGlite) on 2026-12-02 with Supabase's three roles created:
  37/37 checks passed, covering every behaviour under "Verify" step 3, plus identity
  columns refused, duplicate keys refused, 2,500 rows over three batches, the 5% guard
  on both sides of its limit (9 of 200 applied, 11 of 191 refused), and anon/authenticated
  refused while service_role is allowed. A 38,556-row sweep (the size of
  `fly_suitability_truth`) staged in 1.0 s and applied in 2.1 s. During `finish` the
  table stays readable; only writes wait.
- Why staging instead of a `_sync_run` column on every table (the design doc's first
  idea): it gives the same guarantees (never empty, atomic, deletes by natural key,
  failed runs leave the old rows) without a migration on ~60 tables.
