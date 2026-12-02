-- Prompt 253. Merge or retire a venue on Supabase without losing user data.
-- Service role only.

create table if not exists public.venue_merge_log (
  id            bigint generated always as identity primary key,
  done_at       timestamptz not null default now(),
  action        text not null check (action in ('merge', 'retire')),
  from_venue_id text not null,
  to_venue_id   text,
  from_name     text,
  details       jsonb not null
);
alter table public.venue_merge_log enable row level security;
-- no policies: service role only
revoke all on public.venue_merge_log from anon, authenticated;
grant all on public.venue_merge_log to service_role;

-- Every column that points at a venue: each single-column foreign key to
-- venues_new(venue_id) found in the live schema, plus the app's venue columns
-- that carry no foreign key. A listed table or column that does not exist is
-- skipped and reported, never an error.
create or replace function public.venue_reference_columns()
returns table (tbl text, col text, has_fk boolean)
language sql stable security definer set search_path = public as $$
  with fk as (
    select cl.relname::text as tbl, att.attname::text as col
      from pg_constraint c
      join pg_class cl      on cl.oid = c.conrelid
      join pg_namespace ns  on ns.oid = cl.relnamespace and ns.nspname = 'public'
      join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.venues_new'::regclass
       and cardinality(c.conkey) = 1
  ),
  listed(tbl, col) as (values
    ('angler_venue_stats', 'venue_id'), ('fishing_sessions', 'venue_id'),
    ('leaderboard_entries', 'venue_id'), ('notable_fish', 'venue_id'),
    ('session_summaries', 'venue_id'), ('social_cards', 'venue_id'),
    ('stocking_events', 'venue_id'), ('user_profiles', 'home_venue_id'),
    ('user_queries', 'venue_id'), ('user_venue_favourites', 'venue_id'),
    ('user_venue_history', 'venue_id'), ('user_venue_submissions', 'venue_id'),
    ('venue_affiliations', 'venue_id'), ('venue_daily_cards', 'venue_id'),
    ('venue_email_searches', 'venue_id'), ('venue_outreach', 'venue_id'),
    ('venue_stats', 'venue_id')
  )
  select fk.tbl, fk.col, true from fk
  union
  select l.tbl, l.col, false from listed l
   where exists (select 1 from information_schema.columns ic
                  where ic.table_schema = 'public' and ic.table_name = l.tbl and ic.column_name = l.col)
     and not exists (select 1 from fk where fk.tbl = l.tbl and fk.col = l.col)
$$;

-- Re-point (or, with p_to null, only count) every reference to p_from.
-- Rows that would collide with an existing p_to row under a unique index are
-- deleted first (e.g. a user who had both venues as favourites keeps one).
create or replace function public._venue_repoint(p_from text, p_to text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r        record;
  ix       record;
  v_rows   bigint;
  v_coll   bigint;
  v_moved  bigint;
  v_cond   text;
  v_out    jsonb := '[]'::jsonb;
begin
  for r in select * from venue_reference_columns() order by 1, 2 loop
    execute format('select count(*) from public.%I where %I = $1', r.tbl, r.col) into v_rows using p_from;
    v_coll := 0; v_moved := 0;
    if v_rows > 0 and p_to is not null then
      -- unique indexes (incl. primary keys) on this table that contain the column
      for ix in
        select i.indexrelid,
               array(select a.attname::text from unnest(i.indkey) with ordinality k(attnum, ord)
                       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
                      where a.attname <> r.col order by k.ord) as others
          from pg_index i
         where i.indrelid = format('public.%I', r.tbl)::regclass
           and i.indisunique and i.indexprs is null and i.indpred is null
           and exists (select 1 from unnest(i.indkey) k(attnum)
                         join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
                        where a.attname = r.col)
      loop
        v_cond := coalesce((select string_agg(format('b.%1$I is not distinct from a.%1$I', o), ' and ')
                              from unnest(ix.others) o), 'true');
        execute format('delete from public.%1$I a where a.%2$I = $1 and exists '
                       '(select 1 from public.%1$I b where b.%2$I = $2 and %3$s)', r.tbl, r.col, v_cond)
          using p_from, p_to;
        get diagnostics v_moved = row_count;
        v_coll := v_coll + v_moved;
      end loop;
      execute format('update public.%I set %I = $2 where %I = $1', r.tbl, r.col, r.col) using p_from, p_to;
      get diagnostics v_moved = row_count;
    end if;
    if v_rows > 0 then
      v_out := v_out || jsonb_build_object('table', r.tbl, 'column', r.col, 'foreign_key', r.has_fk,
                                           'rows', v_rows, 'duplicates_removed', v_coll, 'moved', v_moved);
    end if;
  end loop;
  return v_out;
end $$;

-- Merge venue p_from into p_to: every reference re-pointed, then p_from deleted.
-- p_dry_run (default true) performs the whole merge and rolls it back, so the
-- report is exactly what a real run would do.
create or replace function public.merge_venue(p_from text, p_to text, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_refs jsonb;
  v_out  jsonb;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'merge_venue: need two different venue ids';
  end if;
  select name into v_name from venues_new where venue_id = p_from for update;
  if not found then raise exception 'merge_venue: % does not exist', p_from; end if;
  perform 1 from venues_new where venue_id = p_to for update;
  if not found then raise exception 'merge_venue: % does not exist', p_to; end if;

  begin
    v_refs := _venue_repoint(p_from, p_to);
    delete from venues_new where venue_id = p_from;   -- fails if anything still points at it
    v_out := jsonb_build_object('action', 'merge', 'from', p_from, 'from_name', v_name, 'to', p_to,
                                'dry_run', p_dry_run, 'references', v_refs);
    if p_dry_run then
      raise exception using errcode = 'P0001', message = 'dry-run rollback';
    end if;
    insert into venue_merge_log (action, from_venue_id, to_venue_id, from_name, details)
    values ('merge', p_from, p_to, v_name, v_out);
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'dry-run rollback' then raise; end if;
  end;
  return v_out;
end $$;

-- Retire a venue with no successor. Refused while anything still points at it
-- (merge it instead), so retiring can never delete a user's favourites or history.
create or replace function public.retire_venue(p_venue text, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_refs jsonb;
  v_out  jsonb;
begin
  select name into v_name from venues_new where venue_id = p_venue for update;
  if not found then raise exception 'retire_venue: % does not exist', p_venue; end if;
  v_refs := _venue_repoint(p_venue, null);
  v_out := jsonb_build_object('action', 'retire', 'venue', p_venue, 'name', v_name,
                              'dry_run', p_dry_run, 'references', v_refs);
  if jsonb_array_length(v_refs) > 0 then
    return v_out || jsonb_build_object('refused', 'still referenced; merge it into another venue instead');
  end if;
  if not p_dry_run then
    delete from venues_new where venue_id = p_venue;
    insert into venue_merge_log (action, from_venue_id, from_name, details)
    values ('retire', p_venue, v_name, v_out);
  end if;
  return v_out;
end $$;

revoke all on function public.venue_reference_columns()               from public, anon, authenticated;
revoke all on function public._venue_repoint(text, text)              from public, anon, authenticated;
revoke all on function public.merge_venue(text, text, boolean)        from public, anon, authenticated;
revoke all on function public.retire_venue(text, boolean)             from public, anon, authenticated;
grant execute on function public.venue_reference_columns()            to service_role;
grant execute on function public._venue_repoint(text, text)           to service_role;
grant execute on function public.merge_venue(text, text, boolean)     to service_role;
grant execute on function public.retire_venue(text, boolean)          to service_role;

notify pgrst, 'reload schema';