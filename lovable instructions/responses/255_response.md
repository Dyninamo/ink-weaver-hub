# 255 — `sync_probe`: a permanent practice table for `publish-table`; tighten the sync tables' grants

## Checklist
- [x] Migration filename: `drizzle/migrations/0006_sync_probe.sql`. Applied without edits, first attempt, no platform error. `diff` against the ```sql block extracted from the prompt: identical (LF line endings; the uploaded prompt has CRLF).
- [x] `sync_probe` exists, RLS on, 0 policies, 0 rows.
- [x] anon and authenticated hold no privileges on the four tables — with one addition to the expected grantee list, see below. `has_table_privilege` is false for both roles for every privilege (select, insert, update, delete, truncate, references, trigger) on `sync_targets`, `sync_runs`, `sync_staging`, `sync_probe`.
- [x] Nothing else changed: no function, page, policy or other table. Files touched: the migration + its Drizzle journal/snapshot, `src/integrations/supabase/types.ts` (auto-regenerated), the prompt copy and this log.
- [x] Response log written (this file).

## Grantees: a third role is listed besides `postgres` / `service_role`
The prompt's `information_schema.role_table_grants` query returned no rows from the role Lovable's query tool runs as (that view only shows grants for roles the caller belongs to), so the grants were read from `pg_class.relacl` instead. All four tables have the same ACL:

```
{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,sandbox_exec=ar/postgres}
```

- `postgres` and `service_role`: all privileges, as expected.
- `sandbox_exec`: SELECT and INSERT. This is a Lovable-managed platform role (used by the build agent's own database access), granted by the platform's default privileges, not by this migration. It is not reachable with the anon or a user key. Lovable does not let a migration alter that role's grants, so it was left alone. If master's check asserts "only `postgres`/`service_role`", it needs to allow `sandbox_exec` too.

## Probes run after the migration
- Anon read of `sync_targets`, `sync_runs`, `sync_staging`, `sync_probe` → each HTTP 401, `42501 permission denied for table <name>` (before 255 the first three returned 200 `[]`).

## Not verified by Lovable
- No authenticated-user request was made; that role's lack of access rests on `has_table_privilege`.
- `Database/_smoke_publish_table.py` and the 252 behaviour checks are master side and were not run here; no call to `publish-table` with admin credentials was made.
