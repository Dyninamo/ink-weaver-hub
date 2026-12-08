-- 280: rod set-up tree (RODS_AND_TRAIL_SPEC §1.2)

-- Stamp updated_at only when the client did not send its own edit time. Both apps send the
-- time of the edit, and conflicts go to the latest EDIT (owner's rule for the diary), so a
-- trigger that always wrote now() would turn an offline phone edit uploaded later into the
-- winner over a newer PWA edit.
create or replace function public.touch_updated_at_if_unset()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at := now();
  end if;
  return new;
end $$;

create table public.angler_lines (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  rod_weight        smallint     check (rod_weight between 0 and 15),
  rod_length_ft     numeric(4,1) check (rod_length_ft between 4 and 20),
  line_profile      text check (line_profile is null or length(line_profile) between 1 and 80),
  line_catalogue_id integer references public.lines(id) on delete set null,
  name              text not null check (length(name) between 1 and 80),
  retired_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- One live line per user, rod and profile. NULLs compared as values, so two "no line chosen"
-- rows on the same rod are still a duplicate.
create unique index angler_lines_one_live
  on public.angler_lines (user_id, coalesce(rod_weight, -1), coalesce(rod_length_ft, -1),
                          lower(coalesce(line_profile, '')))
  where retired_at is null;
create index angler_lines_user on public.angler_lines (user_id);

create table public.angler_rigs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  line_id            uuid not null references public.angler_lines(id) on delete cascade,
  name               text not null check (length(name) between 1 and 80),
  leader_id          integer references public.leaders(id) on delete set null,
  leader_material    text check (leader_material in ('nylon','copolymer','mono','fluoro','furled')),
  leader_length_ft   numeric(4,1) check (leader_length_ft between 0 and 40),
  leader_strength_lb numeric(4,1) check (leader_strength_lb between 0 and 40),
  fly_count          smallint not null default 1 check (fly_count between 1 and 6),
  style              text check (style is null or length(style) between 1 and 40),
  -- The flies on this rig when it was last fished: same shape as a set-up's `flies`
  -- ({ "point": {...}, "top": {...} }), written back when a session ends or the angler
  -- switches away from the rod.
  last_flies         jsonb check (last_flies is null or jsonb_typeof(last_flies) = 'object'),
  last_flies_at      timestamptz,
  last_used_at       timestamptz,
  retired_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index angler_rigs_one_live_name
  on public.angler_rigs (line_id, lower(name)) where retired_at is null;
create index angler_rigs_user on public.angler_rigs (user_id);

-- Which old set-up became which rig. One row per migrated user_presets / user_rod_setups row,
-- so a re-run of the migration changes nothing and 281 can show "moved to ..." if needed.
create table public.rod_tree_migration (
  old_table   text not null check (old_table in ('user_presets','user_rod_setups')),
  old_id      uuid not null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  rig_id      uuid not null references public.angler_rigs(id) on delete cascade,
  migrated_at timestamptz not null default now(),
  primary key (old_table, old_id)
);

create table public.rod_tree_migration_log (
  id         bigserial primary key,
  user_id    uuid not null,
  result     jsonb not null,
  applied_at timestamptz not null default now()
);

-- Added by Lovable (not in the prompt's SQL): explicit Data API grants, which this platform
-- requires for every new public table. The prompt's revokes below still apply after these.
grant select, insert, update, delete on public.angler_lines, public.angler_rigs to authenticated;
grant select on public.rod_tree_migration to authenticated;
grant all on public.angler_lines, public.angler_rigs, public.rod_tree_migration,
             public.rod_tree_migration_log to service_role;
grant usage, select on sequence public.rod_tree_migration_log_id_seq to service_role;

create trigger trg_angler_lines_touch before update on public.angler_lines
  for each row execute function public.touch_updated_at_if_unset();
create trigger trg_angler_rigs_touch before update on public.angler_rigs
  for each row execute function public.touch_updated_at_if_unset();

-- Deleting in the apps is a retire (retired_at set), so past sessions keep their links. Retiring
-- a line retires its live rigs with the same timestamp; un-retiring it (the apps' undo) brings
-- back exactly those rigs and no others.
create or replace function public.angler_lines_retire_cascade()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.retired_at is null and new.retired_at is not null then
    update angler_rigs set retired_at = new.retired_at
     where line_id = new.id and retired_at is null;
  elsif old.retired_at is not null and new.retired_at is null then
    update angler_rigs set retired_at = null
     where line_id = new.id and retired_at = old.retired_at;
  end if;
  return new;
end $$;
create trigger trg_angler_lines_retire after update of retired_at on public.angler_lines
  for each row execute function public.angler_lines_retire_cascade();

-- Links from a session's rods to the tree. Nullable: a rod set up by hand without saving has
-- none. The existing snapshot columns stay the record of what was fished.
alter table public.session_rods
  add column if not exists angler_line_id uuid references public.angler_lines(id) on delete set null,
  add column if not exists angler_rig_id  uuid references public.angler_rigs(id)  on delete set null;

-- Task 2: RLS (owner-only, same as user_presets)
alter table public.angler_lines           enable row level security;
alter table public.angler_rigs            enable row level security;
alter table public.rod_tree_migration     enable row level security;
alter table public.rod_tree_migration_log enable row level security;

create policy "owner reads lines"   on public.angler_lines for select using (auth.uid() = user_id);
create policy "owner inserts lines" on public.angler_lines for insert with check (auth.uid() = user_id);
create policy "owner updates lines" on public.angler_lines for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner deletes lines" on public.angler_lines for delete using (auth.uid() = user_id);

create policy "owner reads rigs"   on public.angler_rigs for select using (auth.uid() = user_id);
-- A rig may only hang off the same user's line.
create policy "owner inserts rigs" on public.angler_rigs for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.angler_lines l where l.id = line_id and l.user_id = auth.uid()));
create policy "owner updates rigs" on public.angler_rigs for update using (auth.uid() = user_id)
  with check (
  auth.uid() = user_id
  and exists (select 1 from public.angler_lines l where l.id = line_id and l.user_id = auth.uid()));
create policy "owner deletes rigs" on public.angler_rigs for delete using (auth.uid() = user_id);

create policy "owner reads own migration map" on public.rod_tree_migration
  for select using (auth.uid() = user_id);
-- rod_tree_migration: no insert/update/delete policy (only apply_rod_tree writes it).
-- rod_tree_migration_log: no policy at all (service_role only).
revoke all on public.rod_tree_migration_log from public, anon, authenticated;
revoke all on public.angler_lines, public.angler_rigs, public.rod_tree_migration from anon;

-- Task 3: the migration function (service_role only)
create or replace function public.apply_rod_tree(p_user uuid, p_tree jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_lines jsonb := coalesce(p_tree->'lines', '[]'::jsonb);
  v_rigs  jsonb := coalesce(p_tree->'rigs',  '[]'::jsonb);
  v_map   jsonb := coalesce(p_tree->'map',   '[]'::jsonb);
  v_li int; v_lu int; v_ri int; v_ru int; v_mi int; v_mu int;
  v_out jsonb;
begin
  if p_user is null then raise exception 'apply_rod_tree: p_user is required'; end if;
  perform 1 from auth.users where id = p_user;
  if not found then raise exception 'apply_rod_tree: unknown user %', p_user; end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_typeof(v_rigs) <> 'array'
     or jsonb_typeof(v_map) <> 'array' then
    raise exception 'apply_rod_tree: lines, rigs and map must be arrays';
  end if;
  if jsonb_array_length(v_lines) > 500 or jsonb_array_length(v_rigs) > 2000
     or jsonb_array_length(v_map) > 5000 then
    raise exception 'apply_rod_tree: tree too large (max 500 lines, 2000 rigs, 5000 map rows)';
  end if;

  -- An id that already exists must belong to this user.
  if exists (select 1 from jsonb_array_elements(v_lines) e
               join angler_lines l on l.id = (e->>'id')::uuid where l.user_id <> p_user) then
    raise exception 'apply_rod_tree: a line id belongs to another user';
  end if;
  if exists (select 1 from jsonb_array_elements(v_rigs) e
               join angler_rigs r on r.id = (e->>'id')::uuid where r.user_id <> p_user) then
    raise exception 'apply_rod_tree: a rig id belongs to another user';
  end if;
  -- Every rig hangs off one of this user's lines (in this tree or already stored).
  if exists (select 1 from jsonb_array_elements(v_rigs) e
              where not exists (select 1 from jsonb_array_elements(v_lines) x
                                 where (x->>'id')::uuid = (e->>'line_id')::uuid)
                and not exists (select 1 from angler_lines l
                                 where l.id = (e->>'line_id')::uuid and l.user_id = p_user)) then
    raise exception 'apply_rod_tree: a rig points at a line that is not this user''s';
  end if;
  -- Every map row names one of this user's old set-ups and one of this user's rigs.
  if exists (select 1 from jsonb_array_elements(v_map) e
              where e->>'old_table' not in ('user_presets','user_rod_setups')
                 or (e->>'old_table' = 'user_presets' and not exists (
                       select 1 from user_presets p where p.id = (e->>'old_id')::uuid and p.user_id = p_user))
                 or (e->>'old_table' = 'user_rod_setups' and not exists (
                       select 1 from user_rod_setups s where s.id = (e->>'old_id')::uuid and s.user_id = p_user))
                 or (not exists (select 1 from jsonb_array_elements(v_rigs) x
                                  where (x->>'id')::uuid = (e->>'rig_id')::uuid)
                     and not exists (select 1 from angler_rigs r
                                      where r.id = (e->>'rig_id')::uuid and r.user_id = p_user))) then
    raise exception 'apply_rod_tree: a map row names a set-up or rig that is not this user''s';
  end if;

  begin
    with src as (
      select * from jsonb_to_recordset(v_lines)
        as x(id uuid, rod_weight smallint, rod_length_ft numeric, line_profile text, name text)
    ), up as (
      insert into angler_lines (id, user_id, rod_weight, rod_length_ft, line_profile, name)
      select id, p_user, rod_weight, rod_length_ft, line_profile, name from src
      on conflict (id) do update
         set rod_weight = excluded.rod_weight, rod_length_ft = excluded.rod_length_ft,
             line_profile = excluded.line_profile, name = excluded.name
       where (angler_lines.rod_weight, angler_lines.rod_length_ft, angler_lines.line_profile, angler_lines.name)
             is distinct from (excluded.rod_weight, excluded.rod_length_ft, excluded.line_profile, excluded.name)
      returning (xmax = 0) as inserted
    )
    select count(*) filter (where inserted), count(*) filter (where not inserted) into v_li, v_lu from up;

    with src as (
      select * from jsonb_to_recordset(v_rigs)
        as x(id uuid, line_id uuid, name text, leader_id integer, leader_material text,
             leader_length_ft numeric, leader_strength_lb numeric, fly_count smallint, style text,
             last_flies jsonb, last_flies_at timestamptz, last_used_at timestamptz)
    ), up as (
      insert into angler_rigs (id, user_id, line_id, name, leader_id, leader_material, leader_length_ft,
                               leader_strength_lb, fly_count, style, last_flies, last_flies_at, last_used_at)
      select id, p_user, line_id, name, leader_id, leader_material, leader_length_ft,
             leader_strength_lb, coalesce(fly_count, 1), style, last_flies, last_flies_at, last_used_at
        from src
      on conflict (id) do update
         set line_id = excluded.line_id, name = excluded.name, leader_id = excluded.leader_id,
             leader_material = excluded.leader_material, leader_length_ft = excluded.leader_length_ft,
             leader_strength_lb = excluded.leader_strength_lb, fly_count = excluded.fly_count,
             style = excluded.style, last_flies = excluded.last_flies,
             last_flies_at = excluded.last_flies_at, last_used_at = excluded.last_used_at
       where (angler_rigs.line_id, angler_rigs.name, angler_rigs.leader_id, angler_rigs.leader_material,
              angler_rigs.leader_length_ft, angler_rigs.leader_strength_lb, angler_rigs.fly_count,
              angler_rigs.style, angler_rigs.last_flies, angler_rigs.last_flies_at, angler_rigs.last_used_at)
             is distinct from
             (excluded.line_id, excluded.name, excluded.leader_id, excluded.leader_material,
              excluded.leader_length_ft, excluded.leader_strength_lb, excluded.fly_count,
              excluded.style, excluded.last_flies, excluded.last_flies_at, excluded.last_used_at)
      returning (xmax = 0) as inserted
    )
    select count(*) filter (where inserted), count(*) filter (where not inserted) into v_ri, v_ru from up;

    with src as (
      select * from jsonb_to_recordset(v_map) as x(old_table text, old_id uuid, rig_id uuid)
    ), up as (
      insert into rod_tree_migration (old_table, old_id, user_id, rig_id)
      select old_table, old_id, p_user, rig_id from src
      on conflict (old_table, old_id) do update set rig_id = excluded.rig_id
       where rod_tree_migration.rig_id is distinct from excluded.rig_id
      returning (xmax = 0) as inserted
    )
    select count(*) filter (where inserted), count(*) filter (where not inserted) into v_mi, v_mu from up;

    v_out := jsonb_build_object(
      'user_id', p_user, 'dry_run', p_dry_run,
      'lines', jsonb_build_object('inserted', v_li, 'updated', v_lu,
                                  'unchanged', jsonb_array_length(v_lines) - v_li - v_lu),
      'rigs',  jsonb_build_object('inserted', v_ri, 'updated', v_ru,
                                  'unchanged', jsonb_array_length(v_rigs) - v_ri - v_ru),
      'map',   jsonb_build_object('inserted', v_mi, 'updated', v_mu,
                                  'unchanged', jsonb_array_length(v_map) - v_mi - v_mu));
    if p_dry_run then
      raise exception using errcode = 'P0001', message = 'dry-run rollback';
    end if;
    insert into rod_tree_migration_log (user_id, result) values (p_user, v_out);
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'dry-run rollback' then raise; end if;
  end;
  return v_out;
end $$;

revoke all on function public.apply_rod_tree(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.apply_rod_tree(uuid, jsonb, boolean) to service_role;

notify pgrst, 'reload schema';