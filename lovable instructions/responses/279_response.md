# 279 response — thirteen "Unknown" spring sessions (one to Grafham, twelve deleted); five orphan venue_stats rows removed

**Applied:** 2026-12-08, 18:51 UTC. One migration,
`drizzle/migrations/0029_unknown_sessions_and_orphan_venue_stats.sql` (backups and Tasks 1–3 in one
transaction; it rolls back unless the counts are exactly 13 found, 1 updated, 12 deleted, 12
tombstones, 5 deleted), then one real `batch-recompute` call. Data only: no function, page or RLS
change, **no Publish needed**.

## Backups

| Table | Rows |
|---|---|
| `_bak_279_sessions` | 13 |
| `_bak_279_session_events` | 51 |
| `_bak_279_session_summaries` | 13 |
| `_bak_279_venue_stats` | 5 |
| `_bak_279_session_trails` (extra, not in the prompt) | 649 |
| `_bak_279_ids` (extra: the 13 ids, `keep` true for `20d9c8e8…`) | 13 |

Each: RLS on, no policy, revoked from PUBLIC/anon/authenticated, granted to service_role. The
trail copy is an extra because the session delete cascades to `session_trails` (268) and the
prompt's backups would not have covered the 649 GPS points.

Before the change all 13 were `venue_name` "Unknown", `venue_id` NULL, `edited_at` NULL,
`source` diary, owner `43928498-…`; each had a summary at `AW-GRAFHAM`. None had rods, weather
log, queries, social cards or notable fish.

## Task 1 — `20d9c8e8…` to Grafham Water

Rows updated: **1**. Now `AW-GRAFHAM` / "Grafham Water", `edited_at` 2026-12-08 18:51:39 UTC.

`batch-recompute {"session_ids":["20d9c8e8-1e2e-46d5-9860-f1ed6d6d0a1e"]}`, admin secret, HTTP 200:

```json
{"success":true,"session_ids":true,"requested":1,"taken":1,"not_taken":0,"processed":1,"failed":0,"skipped_no_venue":0,"skipped_no_owner":0,"summaries_deleted":0,"remaining":0,"total_fish":0,"errors":[],"angler_stats_updated":1,"angler_stats_failed":0,"venue_stats_updated":1,"venue_stats_failed":0}
```

Its summary is at `AW-GRAFHAM`, `total_fish 0`, `blanked true` (13 events, no catch).

## Task 2 — twelve sessions deleted

Rows deleted: **12** (guard `venue_name = 'Unknown'`). By cascade: 38 events, 12 summaries, 649
trail points. `diary_tombstones`: **12** rows of kind `session`, one per id (total 20 → 32). No
event-kind tombstone exists for these sessions; I did not look into why.

Two of the twelve held catches — for the owner to know, since they are gone from the diary:

| Session | Date | Events | Summary fish |
|---|---|---|---|
| `5998d15f…` | 2026-04-29 | 20 | 7 |
| `8bb39feb…` | 2026-05-06 | 7 | 1 |
| `4e1ca4f1…` | 2026-05-16 | 3 | 0 (one catch event, the uncounted one noted in 270) |

The other nine had 0–5 events and no fish.

## Task 3 — five orphan `venue_stats` rows

Deleted: **5** (guard: no `session_summaries` row at that `venue_id`). Values before deletion
(`total_sessions` 0, `total_reports` 0, `report_date_range` NULL on all five):

| venue_id | diary sessions | anglers | catch rate | fish/hour | diary_date_range | updated_at |
|---|---|---|---|---|---|---|
| `5428149d-3b37-4ea8-b71b-bdc6793e90c6` | 4 | 1 | 5.50 | 1.10 | 2025-05-28 to 2025-09-12 | 2026-02-22 12:08:31 |
| `a3bf4a9d-e6f1-421b-a74c-988362461198` | 1 | 1 | NULL | NULL | 2025-05-11 to 2025-05-11 | 2026-02-22 12:02:48 |
| `aa53eea7-c4b4-4bc5-bf68-33910b0ef6bd` | 13 | 1 | 4.85 | 0.84 | 2025-05-08 to 2025-09-28 | 2026-02-22 12:09:02 |
| `d1f0c592-06ae-465e-b17a-ee16febaf0e9` | 4 | 1 | 3.50 | 0.54 | 2025-09-06 to 2025-09-27 | 2026-02-22 12:09:02 |
| `f2a7869a-42f3-462b-9521-f77c68e96132` | 978 | 101 | 2.22 | 0.38 | 2025-03-01 to 2025-10-04 | 2026-02-22 12:08:56 |

## Verify

1. **Differs from the prompt.** `fishing_sessions` with `venue_name = 'Unknown'` is **89**, not 0:
   all 89 are passport catch returns with no owner (`source` passport, `user_id` NULL, dated
   2005–2006 onwards), which this prompt does not cover and I did not touch. Owned sessions named
   "Unknown": **0**. The twelve ids → 0 rows. One `diary_tombstones` row (kind `session`) for each
   of the twelve.
2. `20d9c8e8…` → `AW-GRAFHAM` / Grafham Water; its `session_summaries` row is at `AW-GRAFHAM`.
3. `AW-GRAFHAM`, before → after:

   | | Before | After |
   |---|---|---|
   | `venue_stats.total_diary_sessions` | 24 | 12 |
   | `venue_stats.total_anglers` | 2 | 2 |
   | `venue_stats.mean_catch_rate` / `mean_fish_per_hour` | 0.96 / 0.10 | 1.27 / 0.13 |
   | `venue_stats.diary_date_range` | 2026-04-10 to 2026-11-26 | unchanged |
   | owner `angler_venue_stats` sessions / fish / hours | 23 / 22 / 215.5 | 11 / 14 / 104.4 |
   | owner catch rate / fish per hour / ability | 0.96 / 0.10 / 1 | 1.27 / 0.13 / 1 |
   | other angler `39f78022…` | 1 session, 0 fish | unchanged |

   The counts drop by the 12 summaries that left (8 fish). The figures moved through the 278
   triggers; no figure was written by hand.
4. `venue_stats` → **7** rows, each with a summary behind it (0 without). `session_summaries`
   40 → 28; `angler_venue_stats` 8 → 8.
5. Anon read of each `_bak_279_*` table (all six) → **401**, `42501`.

Owner's diary: 51 sessions → 39; catch events 42 → 33.

## Not checked

- The diary screens: I sign in only as the Lovable test login, which cannot see the owner's diary.
- Master's `pull_diary.py --dry-run` (expects 12 deleted sessions, 1 changed).

## For master

- The 89 ownerless passport "Unknown" sessions remain (Verify 1). Say if they need a venue.
- Six `_bak_279_*` tables now exist, alongside the earlier backups. Dropping any of them needs the
  owner to change "Execute backward incompatible database migrations" (see 278).
- 270's open item "13 Unknown sessions counted at Grafham" is closed by this prompt.
