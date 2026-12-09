# 287 — response: passport returns say whether they were a blank

**2026-12-09. Applied as written: migration `0036_passport_return_outcome.sql` (the prompt's SQL,
word for word). No function, page or RLS change. No Publish needed.**

Before: 43,905 returns, 164,913 fish, 0 rows with `source_id` null, 11,536 with `blank_event_id`,
no `outcome` column.

## Verify

1. `select outcome, count(*) …` → **`Blank 11536`, `Fished 32369`** (43,905 rows, no NULL).
2. `outcome = 'Blank' and blank_event_id is null` → **0**;
   `outcome = 'Fished' and blank_event_id is not null` → **0**.
3. Blank returns with a row in `catch_return_fish` → **0**.
4. `source_id` `is_nullable = 'NO'`.
5. RLS on, 0 policies on `catch_returns` and `catch_return_fish`. Reads of
   `catch_returns?select=id,outcome`:
   - anon → `401`, `42501 permission denied for table catch_returns`;
   - signed in (Lovable test login) → **`403`**, `42501` (the prompt expected 401; PostgREST
     answers a signed-in role without the grant with 403. Same code, nothing readable).
6. Types diff (`src/integrations/supabase/types.ts`, `catch_returns`):

```
Row:     + outcome: string | null        - source_id: string | null   + source_id: string
Insert:  + outcome?: string | null       - source_id?: string | null  + source_id: string
Update:  + outcome?: string | null       - source_id?: string | null  + source_id?: string
```

`outcome` is in no insert path; only master writes the table. The column allows NULL (the check
passes NULL), so a return published without `outcome` would have none.
