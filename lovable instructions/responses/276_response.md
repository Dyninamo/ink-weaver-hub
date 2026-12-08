# 276 response — three April Grafham sessions get their owner; two placeholder test sessions removed

**Applied:** 2026-12-08, 13:57 UTC. Migration `drizzle/migrations/0024_grafham_owner_and_test_sessions.sql`
(the prompt's SQL, in one transaction), then one real `batch-recompute` call. No function, auth,
RLS-policy or `src/` change (only the regenerated `src/integrations/supabase/types.ts`, which now
lists the three backup tables). No Publish → Update needed.

The migration stops and rolls back unless it updates exactly 3 sessions and deletes exactly 2
(`GET DIAGNOSTICS` + `RAISE EXCEPTION`). It applied, so both counts held. The `WHERE` clauses are
the prompt's, not widened.

## Before (read only, 13:56 UTC)

| Item | Value |
|---|---|
| The three Grafham sessions | `user_id` NULL, `source` diary, `edited_at` NULL, `venue_id` AW-GRAFHAM, `is_active` false |
| The two `[TEST]` sessions | `user_id` NULL, `source` diary, dated 2099-01-01 and 2099-01-02 |
| Diary sessions with no owner | 5 |
| `session_summaries` / `angler_venue_stats` / `diary_tombstones` | 37 / 8 / 17 |

Rows held for the two test ids in every public table with a `session_id` column
(`session_events`, `session_rods`, `session_summaries`, `session_trails`, `session_weather_log`,
`share_links`, `social_cards`, `notable_fish`, `user_queries`, `app_events`, `diary_tombstones`,
`venue_email_searches`, `venue_outreach`, and the 269/270 backups):

| Table | Rows |
|---|---|
| `session_events` | 11 |
| every other table | 0 |

`angler_venue_stats` is keyed by user and venue, and these sessions had no owner and no summary,
so it held nothing for them. **The cascade therefore removed nothing**: the 11 events were deleted
by the explicit `DELETE` first, and no other table had a row.

## Task 1 — owner

Rows updated: **3**. All three now `43928498-a5f6-486c-a6ad-3e0b958d505d`. `edited_at` stayed
NULL (the 272 trigger stamps only a signed-in user's write). Backup `_bak_276_session_owner`: 3 rows.

## Task 2 — test sessions

| Delete | Rows |
|---|---|
| `session_events` | 11 |
| `fishing_sessions` | 2 |

Backups: `_bak_276_test_sessions` 2 rows, `_bak_276_test_events` 11 rows. All three `_bak_276_*`
tables: RLS on, no policy, `REVOKE ALL … FROM PUBLIC, anon, authenticated`, `GRANT ALL` to
`service_role`.

**Differs from the prompt — no tombstones were written.** `diary_tombstones` is 17 before and 17
after, with no row for either test id. The 272 delete triggers skip a session whose `user_id` is
NULL (recorded in `272_response.md`: ownerless sessions leave no tombstone, because a tombstone
belongs to a user). Both test sessions had no owner, so their delete left none. Master has neither
session, so its pull has nothing to delete either way. I did not insert tombstones by hand.

## Task 3 — `batch-recompute` (real run, `X-Admin-Secret`, body `{}`, 13:57:30 UTC)

```json
{"success":true,"processed":3,"failed":0,"skipped_no_venue":12,"skipped_no_owner":0,"remaining":0,"total_fish":5,"errors":[],"angler_stats_updated":1,"angler_stats_failed":0,"venue_stats_updated":1,"venue_stats_failed":0}
```
HTTP 200. `processed` 3, the 12 `Home` sessions `skipped_no_venue`, as expected.

The three new summaries (all `venue_id` AW-GRAFHAM, owner's `user_id`):

| Session | Date | Events | Catch events | `total_fish` | Hours | `blanked` |
|---|---|---|---|---|---|---|
| `d66bde7a-…` | 2026-04-10 | 17 | 0 | 0 | 9.78 | true |
| `303ff2bf-…` | 2026-04-17 | 1 | 0 | 0 | 1.57 | true |
| `5eab0bf5-…` | 2026-04-17 | 13 | 5 | 5 | 8.47 | false |

Figures that moved:

| Figure | Before | After |
|---|---|---|
| Owner at AW-GRAFHAM (`angler_venue_stats`) | 20 sessions, 17 fish | 23 sessions, 22 fish, catch rate 0.96, 0.1 fish/hour, 215.5 h, last 2026-11-26 |
| Owner's diary (sessions · catch events) | 48 · 37 | 51 · 42 |
| `venue_stats` AW-GRAFHAM | — | 24 diary sessions, 2 anglers, mean catch rate 0.96, range 2026-04-10 to 2026-11-26 |
| `angler_venue_stats` rows | 8 | 8 (the owner's Grafham row was updated, none added) |

## Verify

| # | Check | Result |
|---|---|---|
| 1 | The three sessions' `user_id` | all `43928498-…` |
| 1 | Diary sessions with `user_id IS NULL` | **0** |
| 2 | `fishing_sessions` for the two test ids | **0** |
| 2 | `session_events` for the two test ids | **0** |
| 3 | Summary for each of the three | yes, 3 rows |
| 3 | Total summaries | 37 → **40** |
| 4 | Anon read of `_bak_276_session_owner` | 401 `42501` |
| 4 | Anon read of `_bak_276_test_sessions` | 401 `42501` |
| 4 | Anon read of `_bak_276_test_events` | 401 `42501` |

## Open

- Master re-checks, then says when the three `_bak_276_*` tables can be dropped.
- No tombstone exists for the two test sessions (see Task 2). Say if master wants them written.
- Not looked at: the three sessions in the diary screens in the browser. The app-check rule allows
  only the Lovable test login, which cannot see the owner's diary.
