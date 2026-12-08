# 280 response — rod set-up tree: tables, `session_rods` links, `apply_rod_tree`, publish-table action, five dump tables

**Applied:** 2026-12-08, 21:03–21:10 UTC. No page or component touched; **no Publish needed**
(`src/integrations/supabase/types.ts` regenerated only). Build OK.

## What was applied

| Task | Where | Result |
|---|---|---|
| 1–3 | `drizzle/migrations/0030_rod_tree_tables_and_migration.sql` (one migration) | Applied first time, no statement rejected. The prompt's SQL is in it word for word, in the prompt's order. |
| 4 | `supabase/functions/publish-table/index.ts` | `Uuid`, `RodTree`, the `apply_rod_tree` union member and `case`; deployed. |
| 5 | `supabase/functions/admin-dump-diary/index.ts` | `user_presets`, `user_rod_setups`, `angler_lines`, `angler_rigs`, `session_rods` added (`// 280: rod tree migration and pull`); deployed. |
| checks | `drizzle/migrations/0031_rod_tree_checks.sql`, saved as `supabase/tests/280_rod_tree_rls.sql` | Passed; writes nothing (SQLSTATE `Z0280` rolls back its rows). |

## Differences from the prompt (three)

1. **Four GRANT statements added to the migration**, between the last `create table` and the
   first trigger. This platform's rule is that every new `public` table carries explicit Data API
   grants. The prompt's `revoke` lines run after them, unchanged.
   ```sql
   grant select, insert, update, delete on public.angler_lines, public.angler_rigs to authenticated;
   grant select on public.rod_tree_migration to authenticated;
   grant all on public.angler_lines, public.angler_rigs, public.rod_tree_migration,
                public.rod_tree_migration_log to service_role;
   grant usage, select on sequence public.rod_tree_migration_log_id_seq to service_role;
   ```
   Note: this database also has default privileges, so `authenticated` holds INSERT/UPDATE/DELETE
   on `rod_tree_migration` at table level; with RLS on and no write policy a signed-in insert is
   still refused (seen below).
2. **`apply_rod_tree` case follows the existing `merge_venue` error mapping**, not the snippet's
   `throw`: a database error returns `422 { "error": "<message>" }` (a `throw` would have become
   `500 "publish failed"` and hidden the ownership / size / duplicate reason from master). Success
   is `200 { "ok": true, "result": <report> }` as in the prompt. The function's `json` helper
   takes the status first, so the snippet could not be pasted as written.
3. **`angler_rigs.leader_id` is `integer` referencing `leaders.id`, which is `bigint` here.**
   Postgres accepted it; an id above 2,147,483,647 could not be stored (the largest today is far
   below). `lines.id` is `integer`, as the prompt assumed.

## Verify

1. Migration `0030` holds Task 1–3. `apply_rod_tree` appears 3 times in `publish-table/index.ts`;
   the five table names are in `admin-dump-diary/index.ts`.
2. `session_rods` has `angler_line_id` and `angler_rig_id`.
3. Auth probes (live):

   | Call | Result |
   |---|---|
   | `publish-table` `apply_rod_tree`, no secret | 401 `Missing admin credentials (X-Admin-Secret or Bearer token)` |
   | same, wrong secret | 401 `Invalid admin secret` |
   | `admin-dump-diary?table=angler_rigs`, no secret | 401 |
   | same, wrong secret | 401 |
   | `?table=bobby_tables`, with the secret | 400, list of the 12 allowed tables |
   | the five new tables, with the secret | 200: `user_presets` 15 rows, `user_rod_setups` 1, `angler_lines` 0, `angler_rigs` 0, `session_rods` 7 |

4. Signed in as the Lovable test login (`1590992b…`), over the Data API:

   | Check | Result |
   |---|---|
   | select `angler_lines` / `angler_rigs` | own rows only (1 line, 2 rigs after the apply below) |
   | insert a rig on a line id that is not theirs | 403 `42501` RLS |
   | insert a line with another `user_id` | 403 `42501` RLS |
   | insert into `rod_tree_migration` | 403 `42501` RLS |
   | `rpc('apply_rod_tree')` signed in / anon | 403 / 401 `permission denied for function apply_rod_tree` |
   | select `rod_tree_migration_log` signed in / anon | 403 / 401 `42501` |
   | anon select `angler_lines`, `angler_rigs` | 401 `42501` |
   | a second live line, same rod, profile `floating` vs `Floating` | 409 `23505` `angler_lines_one_live` |

   With a **real** other user's line (in `0031`, rolled back; a line and rig owned by Claude
   fixture login `04730c73…`, read as the Lovable login with `role authenticated`): sees 1 line
   (own) and 0 rigs; rig insert on the other line refused (`insufficient_privilege`); update of the
   other line and delete of the other rig touch 0 rows; `apply_rod_tree` refuses the other user's
   line id ("belongs to another user") and a rig on it ("not this user's").
5. Retire cascade, as the test login: line `retired_at` set to `2026-12-08T21:10:00+00:00` → both
   rigs carry that same timestamp; set back to null → both live again.

Extra, through `publish-table` with the secret, for the Lovable test login (one line, two rigs,
empty map):

- `dry_run` left out → `lines.inserted 1, rigs.inserted 2`, `dry_run true`; the user then had 0 lines.
- `dry_run false` → same counts; re-applied → `lines.unchanged 1, rigs.unchanged 2`.
- unknown `user_id` → 422 `apply_rod_tree: unknown user …`; `fly_count 9` → 400 `bad field tree.rigs.0.fly_count`.
- Edit-time stamp: a PATCH that sent `updated_at 2026-12-01T09:00:00Z` kept it; a PATCH without it got `now()`.

## Clean-up

The test line was deleted through the owner delete policy (rigs went with it), the two
`rod_tree_migration_log` rows of the test login were deleted, and
`admin-purge-test-data {"agent":"lovable","dry_run":false}` ran (nothing to delete). Now:
`angler_lines` 0, `angler_rigs` 0, `rod_tree_migration` 0, `rod_tree_migration_log` 0.
`user_presets` (15 rows, 2 users) and `user_rod_setups` (1) untouched.

## Not run

- A non-empty `map` (the Lovable test login has no old set-ups), the size cap, and a duplicate
  inside one tree: covered by the prompt's own pre-test, not repeated live.
- Master's `fishtest_ci` dry run / apply / remove.

## For master

- `admin-purge-test-data` does not know the new tables. A test login's lines and rigs go only
  through its own delete policy (or with the account), and `rod_tree_migration_log` rows of a test
  login stay until removed by hand. Say if the purge should cover them.
- No `AGENTS.md` rule added: the file is over its size budget.
