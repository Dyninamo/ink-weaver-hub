-- 285: passport catch returns, out of the diary tables (REPORTS_LAYER_SPEC §4.4).
-- Column types are the ones fishing_sessions / session_events have, so the copy needs no cast.
create table if not exists public.catch_returns (
  id                 uuid primary key,          -- the id the row had in fishing_sessions
  source_id          text,                      -- nullable: one existing return (a build probe) has none
  venue_name         text,
  venue_id           text,
  venue_type         text,
  session_date       date,
  rods               integer,
  weather_conditions text,
  notes              text,
  area               text,
  beat               text,
  fishing_type_raw   text,
  angler_name        text,
  angler_location    text,
  blank_event_id     uuid,                      -- a blank return: the id its blank event had
  blank_fly_pattern  text,
  blank_style        text,
  blank_line_type    text,
  created_at         timestamptz,
  updated_at         timestamptz
);
create index if not exists ix_catch_returns_venue on public.catch_returns (venue_id, session_date);

create table if not exists public.catch_return_fish (
  id           uuid primary key,                -- the id the row had in session_events
  return_id    uuid not null references public.catch_returns(id) on delete cascade,
  sort_order   integer not null default 0,
  species      text,
  fly_pattern  text,
  style        text,
  line_type    text,
  event_time   timestamptz
);
create index if not exists ix_catch_return_fish_return on public.catch_return_fish (return_id);

-- Service role only. This database's default privileges would otherwise give anon and
-- authenticated every right on a new table.
revoke all on public.catch_returns, public.catch_return_fish from public, anon, authenticated;
grant all on public.catch_returns, public.catch_return_fish to service_role;

alter table public.catch_returns     enable row level security;
alter table public.catch_return_fish enable row level security;
-- No policies: only the service role reads or writes them (master, via admin functions).

-- Safety copy of the passport-session columns that catch_returns does not carry
-- (position, weather log, submission status). Locked away; not part of the prompt.
create table public._bak_285_passport_sessions as
  select id, latitude, longitude, submission_status, weather_log, is_active
  from public.fishing_sessions where source = 'passport';
revoke all on public._bak_285_passport_sessions from public, anon, authenticated;
grant all on public._bak_285_passport_sessions to service_role;
alter table public._bak_285_passport_sessions enable row level security;
comment on table public._bak_285_passport_sessions is
  '285: columns of the passport rows deleted from fishing_sessions that catch_returns does not hold. Safety copy; drop once master confirms.';

-- The move writes no tombstones: the two delete triggers from 272 are off for this migration only.
alter table public.session_events   disable trigger trg_272_session_events_tombstone;
alter table public.fishing_sessions disable trigger trg_272_fishing_sessions_tombstone;

-- 285: copy, check, then delete. Any failure rolls the whole migration back.
do $$
declare
  n_s int; n_e_catch int; n_e_blank int; n_r int; n_f int; n_b int;
  n_diary_s int; n_diary_e int; n_diary_s2 int; n_diary_e2 int; n_tomb int; n_tomb2 int;
begin
  select count(*) into n_s from public.fishing_sessions where source = 'passport';
  select count(*) into n_e_catch from public.session_events e join public.fishing_sessions s
    on s.id = e.session_id where s.source = 'passport' and e.event_type = 'catch';
  select count(*) into n_e_blank from public.session_events e join public.fishing_sessions s
    on s.id = e.session_id where s.source = 'passport' and e.event_type = 'blank';
  select count(*) into n_diary_s from public.fishing_sessions where source is distinct from 'passport';
  select count(*) into n_diary_e from public.session_events e join public.fishing_sessions s
    on s.id = e.session_id where s.source is distinct from 'passport';
  select count(*) into n_tomb from public.diary_tombstones;

  -- any other passport event type, or a return with two blanks, stops the move
  if exists (select 1 from public.session_events e join public.fishing_sessions s on s.id = e.session_id
             where s.source = 'passport' and e.event_type not in ('catch', 'blank')) then
    raise exception '285: a passport event is neither catch nor blank';
  end if;
  if exists (select e.session_id from public.session_events e join public.fishing_sessions s
             on s.id = e.session_id where s.source = 'passport' and e.event_type = 'blank'
             group by e.session_id having count(*) > 1) then
    raise exception '285: a passport return has more than one blank event';
  end if;
  -- a passport return with an owner would be somebody's diary: stop
  if exists (select 1 from public.fishing_sessions where source = 'passport' and user_id is not null) then
    raise exception '285: a passport return has an owner';
  end if;

  insert into public.catch_returns (id, source_id, venue_name, venue_id, venue_type, session_date,
      rods, weather_conditions, notes, area, beat, fishing_type_raw, angler_name, angler_location,
      blank_event_id, blank_fly_pattern, blank_style, blank_line_type, created_at, updated_at)
  select s.id, s.source_id, s.venue_name, s.venue_id, s.venue_type, s.session_date, s.rods,
      s.weather_conditions, s.notes, s.area, s.beat, s.fishing_type_raw, s.angler_name,
      s.angler_location, b.id, b.fly_pattern, b.style, b.line_type, s.created_at, s.updated_at
  from public.fishing_sessions s
  left join public.session_events b on b.session_id = s.id and b.event_type = 'blank'
  where s.source = 'passport';

  insert into public.catch_return_fish (id, return_id, sort_order, species, fly_pattern, style,
      line_type, event_time)
  select e.id, e.session_id, e.sort_order, e.species, e.fly_pattern, e.style, e.line_type,
      e.event_time
  from public.session_events e join public.fishing_sessions s on s.id = e.session_id
  where s.source = 'passport' and e.event_type = 'catch';

  select count(*) into n_r from public.catch_returns;
  select count(*) into n_f from public.catch_return_fish;
  select count(*) into n_b from public.catch_returns where blank_event_id is not null;
  if n_r <> n_s or n_f <> n_e_catch or n_b <> n_e_blank then
    raise exception '285: counts differ (returns % / %, fish % / %, blanks % / %)',
      n_r, n_s, n_f, n_e_catch, n_b, n_e_blank;
  end if;

  delete from public.session_events e using public.fishing_sessions s
   where s.id = e.session_id and s.source = 'passport';
  delete from public.fishing_sessions where source = 'passport';

  -- diary rows untouched, nothing passport left, no tombstone written
  select count(*) into n_diary_s2 from public.fishing_sessions;
  select count(*) into n_diary_e2 from public.session_events;
  select count(*) into n_tomb2 from public.diary_tombstones;
  if n_diary_s2 <> n_diary_s or n_diary_e2 <> n_diary_e or n_tomb2 <> n_tomb then
    raise exception '285: diary rows changed (sessions % / %, events % / %, tombstones % / %)',
      n_diary_s2, n_diary_s, n_diary_e2, n_diary_e, n_tomb2, n_tomb;
  end if;

  raise notice '285: moved % returns, % fish, % blanks', n_r, n_f, n_b;
end $$;

alter table public.session_events   enable trigger trg_272_session_events_tombstone;
alter table public.fishing_sessions enable trigger trg_272_fishing_sessions_tombstone;