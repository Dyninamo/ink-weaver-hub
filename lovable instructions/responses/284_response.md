# 284 — response: diary detail in venue advice; "Your record here"

**2026-12-09. All five tasks applied. Functions deployed; Task 5 (`src/`) needs Publish.**

## Task 1 — tables

Migration `0033_venue_diary_detail_tables.sql`: the prompt's SQL word for word, plus Data-API
grants. Types regenerated.

**One thing the prompt did not expect:** this database's default privileges give `anon` and
`authenticated` *every* right on a new public table, so after 0033 `anon` could `select` (RLS
held it to 0 rows, HTTP 200 `[]`). Migration `0034_venue_diary_detail_no_anon_grant.sql` revokes
all from `anon` and `authenticated` on the three tables and grants `select` to `authenticated`.
Now: `anon` → 401 `42501 permission denied`; signed-in → 200 `[]`; `service_role` all.

## Task 2 — `diary_detail`

- `const DIARY_DETAIL_V6 = true`; it needs `ADVICE_V3` (the field sits in that block), so the code
  tests `DIARY_ON = DIARY_DETAIL_V6 && ADVICE_V3`. False = no new reads, fields, prose line or
  cache suffix.
- Cache key ends `${DIARY_ON ? '-d6' : ''}`.
- The three reads are in the `Promise.all` exactly as specified; an error is `console.error`ed and
  read as no rows.
- The maths is in a new pure file `get-venue-advice/diary_detail.ts` (no Deno, no network), which
  the tests import as deployed: `buildDiaryDetail`, `bestHours`, `buildPersonalRecord`,
  `londonHour`, `diaryFactsLine`.
- `best_hours` tie rule (not in the prompt): when two windows hold the same number of catches, the
  one that starts on the busier hour wins, so a single busy hour 14 gives 14–15 ("14:00–16:00"),
  not 13–14. Windows start at hours 0–22.
- Fly names are counted case-insensitively (first spelling kept).
- Prose: one `Diary catches at this venue in <month>: …` line (empty parts left out), and the
  sentence added to `PROSE_SYSTEM`, both only when `DIARY_ON`.

## Task 3 — `personal_record`

- Computed in `respond()` on a **copy** (`{ ...cacheable, personal_record }`), for cache hits too;
  the cached object is never touched. It is in the response and in the saved `queries.advice_json`.
- Reads use the service role filtered by `auth.user.id`; events are read 100 sessions at a time.
- `n_catches_month` counts catches in sessions whose `session_date` is in the advice month (a
  catch may have no time). `best_hours` uses only catches with a time, in Europe/London.
- `depths` leaves out `not_recorded` as well as NULL.
- Contrast: written only when both sides have something to compare and the fly or the depth
  differs (case-insensitive); a shared top depth of `not_recorded` counts as none.
- Any failure: logged, `personal_record: null`, advice returned.

## Task 4 — `get-ai-advice-v2`

```ts
const { data: optedOutRows, error: optedOutErr } = await supabase
  .from("user_preferences").select("user_id").eq("share_diary_for_advice", false);
// If the setting cannot be read, nobody else's diary is used (only the caller's own).
if (optedOutErr) console.error("user_preferences read failed; …", optedOutErr);
const optedOut = new Set((optedOutRows ?? []).map((r: any) => r.user_id));
const summaries = (summariesRes.data ?? []).filter(
  (s: any) => s.user_id === user.id || (!optedOutErr && !optedOut.has(s.user_id)),
);
```

`user` is the signed-in caller (not the body's `user_id`). Added rule: if the setting cannot be
read, the section uses only the caller's own sessions rather than everyone's.

**4.3 — other code that combines diary data across users (not changed):**

| Where | Builds | Shown to others | Honours the setting |
|---|---|---|---|
| `get-ai-advice-v2` Process 3 | "Diary Network" section | yes | **yes (this prompt)** |
| `get-ai-advice-v2` `angler_venue_stats` read (ability weights) | weights for the same section | indirectly | yes in effect: an opted-out angler's summaries are gone, so their weight is unused |
| `generate-venue-cards` | `venue_daily_cards` (rod average, top flies, method per venue per day; read by the venue feed) | yes | **no** |
| SQL `recompute_venue_stats` (via `session_summaries` triggers, `compute-venue-stats`, `batch-recompute`) | `venue_stats` (sessions, fish, anglers, techniques per venue) | table is readable; no app screen reads it today | **no** |
| SQL `recompute_angler_venue_stats` | `angler_venue_stats` | owner only | n/a (own data) |
| `get-fishing-advice` (`diary_as_reports`) | caller's own diary | no | n/a (filtered by the caller) |
| `send-venue-report` | one session, emailed to the venue at the angler's request | the venue | n/a (one angler's own session) |
| `submit-notable-fish` / leaderboard | fish the angler submitted for display | yes | n/a (not diary aggregation) |

No other function reads `session_summaries`, `angler_venue_stats` or `session_events` across users.

## Task 5 — Results page

Two optional fields on `VenueAdviceResponse`; two cards after "Top Flies" (the venue flies card),
each only when its field is not null. Wording as in the prompt, except "1 session" is singular.

## Verify

1. Three tables, RLS on, one `SELECT` policy each to `{authenticated}`; `anon` → 401 `42501`,
   signed-in → 200 (`has_table_privilege('anon', …, 'select')` false on all three). ✔
2. Lovable test login, `LOVABLE-TEST-SW`, `2027-06-10`, no prose: `diary_detail: null`,
   `personal_record: null` (no session there). No auth → 401. ✔
3. `query_cache` rows `venue-advice-LOVABLE-TEST-SW-2027-06-10-false-data-m2-v3-p4-d6` and
   `…-2027-07-10-…-d6`: of `personal_record`, `diary_detail`, `query_id` only `diary_detail` is a
   key. ✔ A second call on the **cache hit**, after a test session with three catches was added:
   `{"n_sessions":1,"n_catches":3,"n_sessions_month":1,"n_catches_month":3,
   "flies":[Snake 2, Diawl Bach 1],"depths":[Upper 2, Mid 1],
   "best_hours":{"from":14,"to":15,"n_catches":3},
   "blended_flies":[Snake 0.154, Diawl Bach 0.077],"contrast":null}`; for July: month counts 0/0.
   With `save_query`, `queries.advice_json` holds `personal_record`. ✔
4. Code above; list above. ✔
5. Deployed source: `DIARY_DETAIL_V6` / `personal_record` / `'-d6'` in `get-venue-advice`
   (6 matching lines); `share_diary_for_advice` in `get-ai-advice-v2` (1). ✔
6. This file.

Browser (preview, Lovable test login, 420 px): reopening the saved card from the dashboard showed
"Your record here" with the figures above and no diaries card; no page errors. 9 new tests
(`src/lib/venueAdviceDiaryDetail.test.ts`), 137/137 pass. Test data purged (two session
tombstones for the test login, 08:47 and 08:48 UTC, are from these purges).

## Not checked

- **`diary_detail` with real rows**: the tables are empty until master publishes. The "From
  anglers' diaries" card and the contrast line were seen only with made-up sample data put into
  the page; the building of the field is covered by the tests only.
- The prose line (no paid call was made), and an opted-out angler in the Diary Network section
  (0 users are opted out).
- `AGENTS.md` has no new rule (it is over its size budget): `DIARY_DETAIL_V6` is the rollback
  switch, and `personal_record` must never reach `query_cache`.
