# 253 — `merge_venue` / `retire_venue`: remove duplicate venues without losing anyone's data

**Date:** 2026-12-02
**Status:** drafted, **not applied**.
**Origin:** `project_documentation/code_opus/SUPABASE_SYNC_DESIGN.md` §2.3 (step 4).
Read from the mirror at `18c9b8e` plus 252/255 (live).

One migration, and two new actions on the existing `publish-table` function. **Change
nothing else**: no other function, table, policy or page.

## Why

Supabase has 918 venues; master has 867. Master merged 47 duplicate venues (the same
water imported twice under two ids), but nothing could remove a venue on Supabase
safely, because users' data points at venues:

- favourites, history, submissions and stocking events are `ON DELETE CASCADE`:
  deleting a duplicate venue would silently **delete users' favourites and history**;
- notable fish, leaderboards, affiliations, social cards, venue cards, outreach and
  email searches block the delete outright;
- sessions, summaries, stats and queries point at venues with no foreign key at all.

A merge has to move everything that points at the old venue onto the surviving venue,
and only then delete the old one, in one transaction.

## How it works

- `merge_venue(from, to, dry_run)` finds every column that points at a venue: every
  single-column foreign key to `venues_new(venue_id)` **in the live schema** (so one added
  outside a migration is still found), plus the app's venue columns that have no foreign
  key (listed in the SQL). It re-points them all to `to`, then deletes `from`. Where a
  unique index would be broken (a user who had **both** venues as favourites), the old
  duplicate row is removed and the surviving venue's row kept. If anything still points at
  `from` when it is deleted, the delete fails and the **whole merge rolls back**.
- **Dry run is the default.** It performs the entire merge and then rolls it back, so its
  report is exactly what a real run would do.
- `retire_venue(venue, dry_run)` removes a venue with no successor, but **refuses** while
  anything points at it ("merge it into another venue instead"), so retiring can never
  delete a user's favourites or history.
- Master-owned tables (advice, rankings, slices, atoms) are not touched: master's next
  publish corrects them.
- Every real merge/retire is written to `venue_merge_log`.

---

## Task 1 — migration

Create `drizzle/migrations/<next>_merge_retire_venue.sql` with exactly this SQL:

```sql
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
```

If the platform rejects a statement, **stop and report the exact error**. Do not rewrite
it: the dry run depends on the `begin … exception when sqlstate 'P0001'` block exactly as
written.

## Task 2 — two actions on `publish-table`

In `supabase/functions/publish-table/index.ts`, add two members to the `Body` union and
two cases to the `switch`. Nothing else in the function changes (gate, size limit, error
mapping).

```ts
const VenueId = z.string().min(1).max(120);
// in the Body discriminatedUnion:
  z.object({
    action: z.literal("merge_venue"),
    from_venue_id: VenueId,
    to_venue_id: VenueId,
    dry_run: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("retire_venue"),
    venue_id: VenueId,
    dry_run: z.boolean().default(true),
  }),
```

```ts
      case "merge_venue": {
        const { data, error } = await supabase.rpc("merge_venue", {
          p_from: body.from_venue_id, p_to: body.to_venue_id, p_dry_run: body.dry_run,
        });
        if (error) return json(422, { error: error.message });
        return json(200, data);
      }
      case "retire_venue": {
        const { data, error } = await supabase.rpc("retire_venue", {
          p_venue: body.venue_id, p_dry_run: body.dry_run,
        });
        if (error) return json(422, { error: error.message });
        return json(200, data);
      }
```

`dry_run` defaults to **true**: a caller has to send `"dry_run": false` to change anything.

## Reply checklist (fill in every line)

- [ ] Migration filename; applied without edits (or the exact error)
- [ ] `venue_merge_log` exists, RLS on, no policies, no anon/authenticated grants
- [ ] The four functions exist; anon and authenticated cannot execute them
- [ ] `publish-table` has the two actions, `dry_run` defaulting to true; nothing else changed; redeployed
- [ ] `select * from venue_reference_columns()` output pasted (the columns a merge will touch)
- [ ] **No real merge or retire run.** Master runs them, after Nick approves each pair
- [ ] Response log `lovable instructions/responses/253_response.md`

## Verify (master side)

1. The migration matches this prompt verbatim; `requireAdmin` still first in `publish-table`.
2. Auth: no creds / anon / wrong secret → 401. Anon `rpc/merge_venue` → 401/403.
3. `merge_venue` without `dry_run` on a real duplicate pair → a report, and `venues_new`,
   favourites and sessions **unchanged** afterwards.
4. Real merges only from master's list of the 51 surplus venues, each pair approved by Nick.

## Context

- **Tested before sending.** The SQL above was run on PostgreSQL 16 (PGlite) on 2026-12-02
  against a schema shaped like Supabase's (CASCADE, NO ACTION and SET NULL foreign keys, a
  unique index that collides, columns with no foreign key, a foreign key that exists only in
  the live schema, a master table): 26/26 checks passed. The dry run left every table
  byte-identical; the real merge moved every reference (the one found only in the live
  schema included), kept one favourite for a user who had both venues, left the master
  table alone, and logged it. Retiring a referenced venue was refused; anon and
  authenticated were refused.
- `venues_new` is registered with publish-table `allow_delete: false` (manifest), so a
  normal publish can never delete a venue; this is the only removal path.
