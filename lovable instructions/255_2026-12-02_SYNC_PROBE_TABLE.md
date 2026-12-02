# 255 — `sync_probe`: a permanent practice table for `publish-table`; tighten the sync tables' grants

**Date:** 2026-12-02
**Status:** drafted, **not applied**.
**Origin:** verification of 252. The behaviour checks need a table to publish into that
holds no real data. Read from the mirror at `18c9b8e`. (253 and 254 are taken.)

One migration only. **Change no function, page, policy or other table.**

## Task 1 — migration

Create `drizzle/migrations/<next>_sync_probe.sql` with exactly this SQL:

```sql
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
```

If the platform rejects a statement, stop and report the exact error; do not rewrite it.

## Reply checklist

- [ ] Migration filename; applied without edits (or the exact error)
- [ ] `sync_probe` exists, RLS on, no policies, empty
- [ ] anon and authenticated hold no privileges on the four tables
      (`select grantee, privilege_type from information_schema.role_table_grants where table_name in ('sync_targets','sync_runs','sync_staging','sync_probe')`
      shows only `postgres`/`service_role`)
- [ ] Nothing else changed
- [ ] Response log `lovable instructions/responses/255_response.md`

## Verify (master side)

`python Database/_smoke_publish_table.py` runs every behaviour from 252's "Verify" step 3
against `sync_probe` through `publish-table` and leaves it empty.
