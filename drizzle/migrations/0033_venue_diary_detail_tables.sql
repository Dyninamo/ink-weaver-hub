-- 284: shared diary detail for venue advice (REPORTS_LAYER_SPEC §4.3). Written only by master
-- through publish-table (service role). Signed-in users read them; anon does not.
create table if not exists public.venue_catch_points (
  point_key   text primary key,          -- one-way hash; identifies no event, session or angler
  venue_id    text    not null,
  year        integer not null,
  month       integer not null,          -- the month only, never the day
  latitude    double precision not null,
  longitude   double precision not null,
  species     text,
  fly_name    text,
  fly_size    integer,
  method      text,
  depth_zone  text,
  retrieve    text,
  line_type   text,
  built_at    timestamptz not null
);
create index if not exists ix_venue_catch_points_venue on public.venue_catch_points (venue_id, month);

create table if not exists public.venue_depth_retrieve (
  venue_id    text    not null,
  month       integer not null,
  depth_zone  text    not null,          -- the apps' depth words, or 'not_recorded'
  retrieve    text    not null,
  line_type   text    not null,
  n_catches   integer not null,
  n_sessions  integer not null,
  built_at    timestamptz not null,
  primary key (venue_id, month, depth_zone, retrieve, line_type)
);

create table if not exists public.venue_catch_times (
  venue_id    text    not null,
  month       integer not null,
  hour_local  integer not null,          -- 0-23, UK local time
  n_catches   integer not null,
  n_sessions  integer not null,
  n_diary     integer not null,
  n_passport  integer not null,
  built_at    timestamptz not null,
  primary key (venue_id, month, hour_local)
);

-- Data API grants (this platform grants nothing on new public tables by default).
grant select on public.venue_catch_points   to authenticated;
grant select on public.venue_depth_retrieve to authenticated;
grant select on public.venue_catch_times    to authenticated;
grant all on public.venue_catch_points   to service_role;
grant all on public.venue_depth_retrieve to service_role;
grant all on public.venue_catch_times    to service_role;

alter table public.venue_catch_points   enable row level security;
alter table public.venue_depth_retrieve enable row level security;
alter table public.venue_catch_times    enable row level security;

create policy "signed-in users read venue_catch_points"   on public.venue_catch_points
  for select to authenticated using (true);
create policy "signed-in users read venue_depth_retrieve" on public.venue_depth_retrieve
  for select to authenticated using (true);
create policy "signed-in users read venue_catch_times"    on public.venue_catch_times
  for select to authenticated using (true);
-- No insert/update/delete policies: only the service role (publish-table) writes.
-- No grant to anon.