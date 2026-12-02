# 253 — response

**Date:** 2026-12-02
**Status:** applied and deployed. No real merge or retire run; no dry run run either (no admin credentials on this side).

## Reply checklist

- [x] **Migration:** `drizzle/migrations/0007_merge_retire_venue.sql`, applied without edits on the first attempt. Matches the prompt's SQL exactly, except LF line endings (prompt file is CRLF) and no trailing newline after the last statement.
- [x] **`venue_merge_log`:** exists, RLS on, 0 policies, no anon/authenticated grants.
  ACL: `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,sandbox_exec=ar/postgres}`.
  `sandbox_exec` (SELECT, INSERT) is Lovable's managed role, granted by platform defaults, as on the 252/255 tables; not reachable with the anon or a user key and not changeable by a migration.
  Anon read → 401 `permission denied for table venue_merge_log`.
- [x] **The four functions exist**, all SECURITY DEFINER, ACL on each `{postgres=X/postgres,service_role=X/postgres}`.
  Anon `rpc/merge_venue`, `rpc/retire_venue`, `rpc/venue_reference_columns`, `rpc/_venue_repoint` → 401 `42501 permission denied for function …`.
  Authenticated: no EXECUTE in the ACL; no signed-in request was made.
- [x] **`publish-table`:** `VenueId` plus the two `Body` members and two `switch` cases added as given, `dry_run` defaulting to true. Nothing else changed (`requireAdmin` still first, size limit, error mapping). Redeployed.
  No creds → 401, anon key → 401, wrong `X-Admin-Secret` → 401 (all with a `merge_venue` body).
- [x] **`venue_reference_columns()` output** (18 rows). The query tool's role cannot execute the function (`permission denied`, as intended), so this is the function's own SQL body run inline against the live schema:

  | tbl | col | has_fk |
  |---|---|---|
  | angler_venue_stats | venue_id | false |
  | fishing_sessions | venue_id | false |
  | leaderboard_entries | venue_id | true |
  | notable_fish | venue_id | true |
  | session_summaries | venue_id | false |
  | session_venue_map | venue_id | true |
  | social_cards | venue_id | true |
  | stocking_events | venue_id | true |
  | user_profiles | home_venue_id | true |
  | user_queries | venue_id | false |
  | user_venue_favourites | venue_id | true |
  | user_venue_history | venue_id | true |
  | user_venue_submissions | venue_id | true |
  | venue_affiliations | venue_id | true |
  | venue_daily_cards | venue_id | true |
  | venue_email_searches | venue_id | true |
  | venue_outreach | venue_id | true |
  | venue_stats | venue_id | false |

- [x] **No real merge or retire run.** `venues_new` = 918 rows, `venue_merge_log` empty.
- [x] Response log: this file.

## To note

- **`session_venue_map.venue_id`** is not in the prompt's listed columns; it was found through its live foreign key to `venues_new`, so a merge will re-point it too (and drop rows that collide under a unique index). If master treats that table as master-owned, its next publish will overwrite it anyway.
- The other 17 rows are exactly the prompt's listed columns; none was skipped as missing.

## Not checked

- Verify step 3 (a `merge_venue` dry run on a real duplicate pair, tables unchanged afterwards) and the 422 paths: these need the admin secret.
- A signed-in (authenticated) call to the four functions.
