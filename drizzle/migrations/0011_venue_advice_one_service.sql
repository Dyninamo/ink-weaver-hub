-- 262: the venue's advice sections, projected on master from its slice
-- (scripts/tactical/build_venue_advice_bundle.py build_entry: keys v, f, sp, t, m, n).
alter table public.venue_slices add column if not exists advice jsonb;

-- 262: tactical-plan templates, published from master (config/tactical_plans.json).
create table if not exists public.advice_tactical_plans (
  water_kind  text    not null,   -- stillwater_large | stillwater_small | stillwater_wild | river_spate | river_chalk
  season      text    not null,   -- winter | early_spring | late_spring | summer | autumn
  slot        integer not null,   -- 0-based order within the plan
  label       text    not null,
  rig         text    not null,
  flies       text    not null,
  where_text  text    not null,
  why         text    not null,
  primary key (water_kind, season, slot)
);
-- Added by Lovable (not in the prompt): make "service role only" explicit in the grants too.
revoke all on public.advice_tactical_plans from anon, authenticated;
grant all on public.advice_tactical_plans to service_role;
alter table public.advice_tactical_plans enable row level security;
-- No policies: only the service role (this function, publish-table) reads or writes it.