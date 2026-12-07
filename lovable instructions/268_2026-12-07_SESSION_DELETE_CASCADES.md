# 268 — deleting a diary session works: its own rows go with it

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** master's scripted tour of the published site (`scripts/tools/pwa_e2e_tour.py`, test
account) found that "Delete Session" never deletes a session that has a GPS trail. Reproduced
directly: deleting the `fishing_sessions` row the way `deleteSession` does
(`src/services/diaryService.ts:385`, a bare delete of the session row) returns

```
409 · 23503 · update or delete on table "fishing_sessions" violates foreign key constraint
"session_trail…" — Key is still referenced from table "session_trails".
```

`session_trails.session_id` (and `session_weather_log.session_id`, created in the same migration
`20260427175606`) reference `fishing_sessions(id)` **without** `ON DELETE CASCADE`. Since prompt 265
every web session keeps a trail, and phone sessions have trails too, so in practice **no recorded
session can be deleted**. The app says "Session deleted." at once, moves to the diary, and only shows
"Failed to delete" 8 seconds later, easily missed. Lovable's exhaustive run tested Delete → Undo, not
the delete itself, so it did not show up there.

**Scope:** one migration, and one small change to the delete's failure message. No other code,
function, or table change.

## Task 1 — read the live constraints first

Run and **paste the result into the response** (the migration files may not match the live
database):

```sql
SELECT c.conrelid::regclass AS table_name, c.conname, a.attname AS column_name,
       a.attnotnull AS not_null,
       CASE c.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
                          WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END AS on_delete
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
WHERE c.contype = 'f' AND c.confrelid = 'public.fishing_sessions'::regclass
ORDER BY 1;
```

## Task 2 — one rule per referencing table

Recreate each foreign key that does not already have the rule below (drop and add the constraint
with the **same name**, in one migration):

| Table | Rule | Why |
|---|---|---|
| `session_events`, `session_rods`, `session_trails`, `session_weather_log`, `session_summaries` | `ON DELETE CASCADE` | The session's own data; meaningless without it |
| `notable_fish`, `social_cards`, `user_queries` | `ON DELETE SET NULL` | They can outlive the session (a fish, a post, a question) and only lose the link |

- If a `SET NULL` column is `NOT NULL`, **do not change it**: leave that constraint as it is and say
  so in the response (that table would then still block the delete, and needs a decision).
- Any other table that Task 1 finds referencing `fishing_sessions`: leave it unchanged and list it
  in the response.

## Task 3 — a failed delete is not hidden

In `DiaryEntry.tsx` `doDelete` (around line 197), when `deleteSession` throws, show the error with
the session's venue and date and **no auto-dismiss**, e.g.
`toast.error("Couldn't delete the <venue> session of <date>: <message>", { duration: Infinity })`.
Leave the 8-second undo as it is.

## Verify

1. Task 1's query, run again after the migration, shows the rules in Task 2's table (or the
   exceptions you reported).
2. On a session of the owner's choosing **with a trail** (Lovable's own test session
   `5adf99f6-e616-4a12-8590-ec0faa601d88` is the natural one, if the owner agrees): Delete Session,
   wait 10 s, and confirm the `fishing_sessions` row **and** its `session_trails`,
   `session_weather_log`, `session_events`, `session_rods` and `session_summaries` rows are gone.
   Deleting a session does **not** recompute `angler_venue_stats` or `venue_stats`; if the owner
   asks, recompute them for the session's venue afterwards and report the before/after figures.
3. Master re-runs `python scripts/tools/pwa_e2e_tour.py --only diary`; its "session deleted after
   the undo window" check must pass.

## Rollback

Recreate each changed constraint with its previous rule (from Task 1's output). No data is changed
by the migration itself.
