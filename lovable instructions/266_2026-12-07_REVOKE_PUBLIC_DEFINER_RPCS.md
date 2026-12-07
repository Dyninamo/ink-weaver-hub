# 266 — close two public database functions (auto-end and witness count)

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** Lovable's full debug report (`responses/lovable_1_2026-12-07_FULL_DEBUG_AND_IMPROVEMENTS.md`,
findings A1 and A2), confirmed from master the same evening with the public anon key and harmless
arguments:

- `POST /rest/v1/rpc/auto_end_stale_diary_sessions {"p_max_age_hours": 1000000}` → **200 `[]`**.
  The function ran. With `0` it would end every active diary session for every user and return
  each one's user id and venue.
- `POST /rest/v1/rpc/increment_notable_fish_witnesses {"p_fish_id": "00000000-…"}` → **400
  "notable_fish not found"**, raised inside the function, so it ran. With a real fish id it adds a
  witness (and 5 confidence points on the first call) with no witness row.

Both are `SECURITY DEFINER` and executable by `anon` and `authenticated`, because Postgres grants
EXECUTE on a new function to PUBLIC unless it is revoked. Neither needs it:

- `auto_end_stale_diary_sessions` is called only by the pg_cron job
  `auto-end-stale-diary-sessions` (`*/30 * * * *`), which runs inside the database as the job's
  owner, not as `anon`/`authenticated`.
- `increment_notable_fish_witnesses` is called only by `witness-notable-fish` (line 77) through a
  service-role client (lines 19–21).

`purge_expired_verification_codes()` is in the same state (harmless, but nothing outside the
database calls it).

**Scope:** one migration and one line in `AGENTS.md`. Do not change the functions' bodies, any edge
function, any table or any client code.

## Task 1 — migration

```sql
-- 266: these definer functions are for the cron job and service-role callers only.
-- PUBLIC held EXECUTE by default, so the anon key could call them over /rest/v1/rpc.
REVOKE EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purge_expired_verification_codes()       FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer)   TO service_role;
GRANT  EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid)   TO service_role;
GRANT  EXECUTE ON FUNCTION public.purge_expired_verification_codes()       TO service_role;
```

If a signature differs from the one above, use the real one (check `pg_proc`) and say so in the
response. Do not use `CREATE OR REPLACE` on these functions in this prompt.

## Task 2 — the rule, so the next one is not public

Add to `AGENTS.md`, beside the existing rollback-switch rule:

> Every new `SECURITY DEFINER` function: in the same migration,
> `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated` and `GRANT EXECUTE` only to the roles that
> call it. Postgres grants EXECUTE to PUBLIC by default. (Prompt 266: two such functions were
> callable with the anon key.)

## Verify

1. After the migration, for each of the three functions,
   `has_function_privilege('anon', '<signature>', 'EXECUTE')` and the same for `authenticated` are
   **false**; for `service_role`, **true**.
2. `POST /rest/v1/rpc/auto_end_stale_diary_sessions {"p_max_age_hours": 1000000}` with the anon key
   → 401 or 403 (permission denied), not 200.
3. `POST /rest/v1/rpc/increment_notable_fish_witnesses {"p_fish_id": "00000000-0000-0000-0000-000000000000"}`
   with the anon key → 401 or 403, not the "notable_fish not found" error.
4. The cron job still runs: after the next :00 or :30, `cron.job_run_details` for
   `auto-end-stale-diary-sessions` shows a run with `status = 'succeeded'` later than the migration.
5. Report which other `public` `SECURITY DEFINER` functions remain executable by `anon` (the debug
   report's table), unchanged, so the list is on record.

Master re-runs checks 2 and 3 with the same harmless arguments.

## Rollback

```sql
GRANT EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_verification_codes()     TO PUBLIC;
```

(Only if the cron job or `witness-notable-fish` fails afterwards; neither should, as above.)
