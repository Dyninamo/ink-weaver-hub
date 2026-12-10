# 308 — Move four fly tables' id counters past their highest id

**Date:** 2026-12-10
**Status:** drafted, **send now** (one small task).
**Origin:** Nick approved the one clean fly-catalogue publish on 2026-12-10. `publish-table` (252)
refused four tables with `duplicate key value violates unique constraint "<table>_pkey"`:
the rows already there were loaded with explicit ids, so each table's id sequence is behind
`max(id)` and new rows are given ids already in use. Nothing was changed by the refusals.
**Not in this prompt:** anything else. The rest of the queued work stays in the next batch.

## Task — one migration

For each of `public.flies`, `public.fly_species_link`, `public.fly_water_type_monthly` and
`public.fly_monthly_availability`, set the sequence behind `id` to the table's current highest id:

```sql
SELECT setval(pg_get_serial_sequence('public.flies', 'id'),
              (SELECT COALESCE(MAX(id), 1) FROM public.flies));
-- and the same for the other three tables
```

If `pg_get_serial_sequence` returns NULL for a table (an identity column or a default that
is not a sequence), say what the `id` default is for that table and use the matching command
(`ALTER TABLE ... ALTER COLUMN id RESTART WITH max+1` for an identity column).

Additive only: no column, constraint, row or policy changes.

## Verification

For each of the four tables, report `max(id)` and the sequence's `last_value` after the
migration (they should be equal). Unit tests only; no live testing.

## Response

Write `lovable instructions/responses/308_response.md`, kept short: the four pairs of
numbers, anything not run, then credits used and credits remaining.
