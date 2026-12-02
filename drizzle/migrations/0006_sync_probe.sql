-- Prompt 255. A permanent, data-free target for publish-table checks
-- (master's Database/_smoke_publish_table.py). Service role only.
create table if not exists public.sync_probe (
  k   text primary key,
  v   text,
  grp text
);
alter table public.sync_probe enable row level security;
-- no policies: service role only
grant all on public.sync_probe to service_role;

-- The project's default privileges give anon/authenticated table grants on new
-- tables. RLS with no policies already blocks them (verified for 252); revoke
-- anyway so the sync tables never depend on RLS alone.
revoke all on public.sync_targets, public.sync_runs, public.sync_staging, public.sync_probe
  from anon, authenticated;

notify pgrst, 'reload schema';