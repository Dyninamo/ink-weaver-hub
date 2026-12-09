# 289 — response: passport leftovers out of the diary tables

**2026-12-09. All four tasks applied. Migration `0037_passport_leftovers_out_of_diary_tables.sql`
(the prompt's SQL, word for word). `batch-recompute` and `compute-session-summary` redeployed.
Task 4 is comments only; Publish when convenient.**

## Task 1 — the list, before

| kind | name | definition |
|---|---|---|
| trigger | `fishing_sessions_passport_inactive` | `BEFORE INSERT OR UPDATE ON fishing_sessions FOR EACH ROW EXECUTE FUNCTION fishing_sessions_enforce_passport_inactive()` |
| function | `fishing_sessions_enforce_passport_inactive` | `IF NEW.source = 'passport' AND NEW.is_active = true THEN NEW.is_active := false` |
| function | `diary_tombstone_session` | names passport only in a comment: "Sessions with no owner (passport returns) are loaded by master, not edited by a user." then `IF OLD.user_id IS NOT NULL THEN INSERT …` |
| index | `idx_sessions_angler` | `btree (angler_name, angler_location)` on `fishing_sessions` |
| index | `idx_sessions_area` | `btree (area)` on `fishing_sessions` |

No policy names passport.

`grep -rn -i passport supabase/functions src` (without `types.ts` and tests):

```
src/pages/DiaryEntry.tsx:380                              comment (274)
src/lib/eventTime.ts:1                                    comment (274)
src/services/diaryService.ts:40                           comment (274)
supabase/functions/batch-recompute/index.ts:74,106,117    comments (275)
supabase/functions/_shared/session_summary_write.ts:103   comment (274)
supabase/functions/_shared/session_allocation.ts:114      comment (274)
supabase/functions/admin-dump-diary/index.ts:19           285 table list (kept)
src/components/VenueSubmissionForm.tsx:253                has_passport: false (venue field, kept)
```

No code branch runs only for passport rows; nothing writes `source = 'passport'`.

## Task 2 — database

Trigger, its function and both indexes dropped; `fishing_sessions_no_passport` added and
validated (`fishing_sessions` held 40 rows, all `source = 'diary'`).

**Left and reported:** `diary_tombstone_session`. Its condition is `user_id IS NOT NULL`, not
`source = 'passport'`, and it still decides whether a delete leaves a tombstone, so it does more
than a passport branch. Only its comment is out of date; the function is unchanged.

## Task 3 — functions

- `batch-recompute`: four comments (the three in the prompt, and the "belt and braces" one at the
  `session_ids` path) now read `// a session with no owner has no summary and reaches no shared figure`.
- `_shared/session_allocation.ts` `hasEventTime` and `_shared/session_summary_write.ts`: "An event
  may have no recorded time (e.g. placed by hand) …".
- No branch removed. Redeployed `batch-recompute` and `compute-session-summary` (the two that
  import the shared files).

## Task 4 — PWA comments

`src/lib/eventTime.ts`, `src/pages/DiaryEntry.tsx`, `src/services/diaryService.ts`: comments only.
`VenueSubmissionForm.tsx` untouched.

## Verify

1. Above.
2. `pg_trigger` 0, `pg_proc` 0, `pg_indexes` 0 for the four names.
3. `insert into fishing_sessions (venue_name, session_date, source) values
   ('Lovable Test Stillwater', '2026-12-09', 'passport')` as the privileged role →
   `23514 … violates check constraint "fishing_sessions_no_passport"`. Nothing written.
4. Lovable test login, Lovable Test Stillwater: `upload-diary-sessions` → `{"inserted":1,
   "skipped":[],"failed":0}`; `upload-diary-events` (one catch) → the same;
   `compute-session-summary` → `200 {success:true, weather_periods:1, total_fish:1,
   test_session:true}`; `session_summaries` row `LOVABLE-TEST-SW`, `total_fish 1`. Purged
   (`fishing_sessions 1`, `session_summaries 1`); both reads empty afterwards.
5. `catch_returns` 43,905 / `catch_return_fish` 164,913, unchanged.
6. 137 / 137 unit tests pass; build OK.
