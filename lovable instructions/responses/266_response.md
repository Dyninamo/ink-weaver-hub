# 266 — response

**Prompt:** `266_2026-12-07_REVOKE_PUBLIC_DEFINER_RPCS.md`
**Status:** applied 2026-12-07, about 21:42 UTC. Migration and `AGENTS.md` rule only; no function body, edge function, table or client code changed. Verify 1–5 all done.

## Changes

- **Task 1:** `drizzle/migrations/0013_revoke_public_definer_rpcs.sql`, the prompt's SQL unchanged, applied on the first attempt. The three signatures matched `pg_proc` exactly: `auto_end_stale_diary_sessions(integer)`, `increment_notable_fish_witnesses(uuid)`, `purge_expired_verification_codes()`.
- **Task 2:** the rule is in `AGENTS.md`, directly after the last rollback-switch rule, with the prompt's wording.

## Verify

1. `has_function_privilege`, after the migration:

   | Function | anon | authenticated | service_role | ACL |
   |---|---|---|---|---|
   | `auto_end_stale_diary_sessions(integer)` | false | false | true | `postgres`, `service_role` |
   | `increment_notable_fish_witnesses(uuid)` | false | false | true | `postgres`, `service_role` |
   | `purge_expired_verification_codes()` | false | false | true | `postgres`, `service_role` |

2. Anon key, `POST /rest/v1/rpc/auto_end_stale_diary_sessions {"p_max_age_hours": 1000000}` → **401**, `42501 permission denied for function auto_end_stale_diary_sessions`.
3. Anon key, `POST /rest/v1/rpc/increment_notable_fish_witnesses {"p_fish_id": "00000000-0000-0000-0000-000000000000"}` → **401**, `42501 permission denied for function increment_notable_fish_witnesses`. Not the "notable_fish not found" error.
   Also `purge_expired_verification_codes {}` → **401**, `42501`.
4. Cron: job `auto-end-stale-diary-sessions` runs as `postgres` (the function's owner). `cron.job_run_details` shows a run starting **2026-12-07 22:00:00.04 UTC**, `status = succeeded`, `return_message = 1 row`, after the migration. The run before it (21:30:00) was before the migration. A diary session that was active at 22:00 (started 21:55) was correctly left active.
5. Other `public` `SECURITY DEFINER` functions still executable by `anon`, **unchanged**. Each was called with the anon key and its body read:

   | Function | anon call returned | Why it is still open |
   |---|---|---|
   | `get_my_profile_id()` | 200 `null` | RLS helper on `auth.uid()`. Used by policies whose role list is PUBLIC on `card_replies`, `group_memberships`, `social_cards`, `social_groups`; revoking from `anon` would turn those policies into permission errors for anonymous requests instead of empty results |
   | `get_my_group_ids()` | 200 `[]` | Same four tables, same reason |
   | `is_group_admin(uuid)` | 200 `false` | Used by PUBLIC-role policies on `group_memberships` |
   | `current_user_managed_venue_ids()` | 200 `[]` | Every policy using it is `authenticated`-only (`fishery_groups`, `stocking_events`), so this one **could** be revoked from `anon` safely |
   | `current_user_writable_venue_ids()` | 200 `[]` | Same: `authenticated`-only policies on `stocking_events`; could be revoked from `anon` |
   | `suggest_venues(text, int)` | 200, one row for `grafhm` with `lim: 50` (capped at 10 in the body) | Public by design (venue search) |
   | `get_share_link(text)` | 200 `[]` for a bad token | Public by design (share pages); the only way to resolve a token |
   | `increment_share_view(text)` | not called (it writes) | Public by design; anyone holding a token can raise its view count |
   | `handle_new_user()` | **404** `PGRST202` | Trigger function; the REST API does not expose it, so the grant is unreachable |

   Executable by `authenticated` but not `anon`, unchanged and intended: `get_recent_venue_reports(text)`, `record_reference_value(text, text, text)`.
   All other definer functions (`_venue_repoint`, `clear_table`, `consume_ai_quota`, `merge_venue`, `retire_venue`, `sync_begin`, `sync_finish`, `sync_register`, `sync_stage`, `venue_reference_columns`) were already `postgres` + `service_role` only.

## Not checked

- `witness-notable-fish` was not called end to end: it would add a witness to a real fish. It uses a service-role client (lines 19–21), and `service_role` holds EXECUTE (Verify 1).
- No `authenticated` REST call was made to the three functions; Verify 1 shows the privilege is gone.
- The policy list in Verify 5 was read from `pg_policy`; the output was cut off part-way through the alphabet (after `venue_daily_cards`), so tables later than that may also use these helpers.

## For master

- Checks 2 and 3 are ready to re-run.
- If you want the list in Verify 5 shorter: `current_user_managed_venue_ids()` and `current_user_writable_venue_ids()` can lose `anon` with no policy change. The three group helpers cannot until their policies are scoped `TO authenticated`.
