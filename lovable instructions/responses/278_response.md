# 278 response — venue and angler figures follow a session that moves or goes; 277 tidy-up

**Applied:** 2026-12-08, 17:59–18:12 UTC. Migrations `0026_figures_follow_session_summaries.sql`
(functions and triggers), `0027_figures_follow_session_summaries_checks.sql` (the regression suite,
rolled back; also saved as `supabase/tests/278_figures_follow_summaries.sql`),
`0028_deprecate_bak_277_bain_sessions.sql`. `compute-session-summary`, `batch-recompute`,
`compute-angler-stats` and `compute-venue-stats` redeployed. **No `src/` page change, no Publish
needed** (only two test files under `src/lib`).

**One item not done:** `DROP TABLE _bak_277_bain_sessions` was refused (see Task 5).

## How it is built (differs from the prompt's wording, same outcome)

The prompt asks for the figure code to be changed in each function and for a delete to recompute
"server-side (a trigger or the function the delete already goes through)". The PWA deletes a
session with a direct table delete, so there is no function to hook; and the database has no way to
call an edge function (`pg_net` is not installed). So the figure maths now lives **once, in SQL**:

- `recompute_angler_venue_stats(p_user uuid, p_venue text) → jsonb`
- `recompute_venue_stats(p_venue text) → jsonb`
- `session_summaries_refresh_figures()` — three statement-level triggers on `session_summaries`
  (`trg_278_summaries_figures_ins / _upd / _del`, with transition tables). After any insert, update
  or delete of summaries it runs the angler function for each distinct (user, venue) and then the
  venue function for each distinct venue, **for the old rows and the new rows**. A failure inside
  is logged as a Postgres WARNING and never blocks the diary write that caused it.

All three are `SECURITY DEFINER`, `search_path = public`, EXECUTE revoked from PUBLIC, anon and
authenticated; the two recompute functions are granted to `service_role` only. The four edge
functions no longer carry a copy: they call the two functions by RPC (the "one shared helper"
option of Task 2). The inline copies in `compute-session-summary` and `batch-recompute` and the
bodies of `compute-angler-stats` / `compute-venue-stats` are deleted.

**"No change to how a figure is calculated":** the SQL mirrors the TypeScript line for line
(`Math.round(x)` is `floor(x + 0.5)` in float8; `technique || 'Unknown'`; qualified = 3+ sessions;
`general_ability` only when the venue mean is > 0). The suite recomputes **every real
`angler_venue_stats` row (8) and every `venue_stats` row that has a summary behind it (7)** and
compares every column except `updated_at` with what the old code had stored: **all identical**.

## Task 1 — the venue a session left is recomputed

New `supabase/functions/_shared/session_summary_write.ts` (no Deno or network use), called by both
`compute-session-summary` and `batch-recompute`:

1. `writeSessionSummary` first reads the session's existing summary (`id, venue_id, user_id`).
2. Home (269 rule) or no venue match: an existing summary is **deleted**, and the old
   (user, venue) is returned for refresh. `compute-session-summary` still answers `204`.
3. Otherwise the summary is upserted as before; the new (user, venue) and, when the venue or the
   owner changed, the old one are returned. `refreshFigures` then runs the angler RPCs, then the
   venue RPCs. 271: a pair with a fixture user or fixture venue is left out (the SQL refuses it
   too). The trigger has already done the same work at the write; the explicit calls are there so
   a failure is counted and logged by the function.

Response of `compute-session-summary`: fields only added — `previous_venue_id` when the summary
moved. Venue lookup is now the live path's (`limit(1)`) in both functions; `batch-recompute` used
to treat a duplicate `session_venue_map` name as "no venue".

## Task 2 — no sessions, no figures

- Angler: no summaries for (user, venue) → the `angler_venue_stats` row is deleted.
- Venue: **checked first** — nothing writes `total_sessions`, `total_reports` or
  `report_date_range` (no edge function mentions them; all 12 rows have 0 / 0 / NULL). So the row
  is **deleted** when the venue has no (non-fixture) summaries. Belt and braces: if a row ever
  does hold a non-zero report column, it is kept and only the diary columns are set to 0 / NULL.
- `compute-angler-stats` / `compute-venue-stats` call the same SQL. Their responses keep every
  field; added `figures_removed` (and `figures_cleared` for the venue) when there is nothing left.

## Task 3 — every path that deletes a session

`session_summaries.session_id → fishing_sessions(id) ON DELETE CASCADE` (already there), so the
summary goes with the session on every path, and the new delete trigger on `session_summaries`
recomputes its user + venue and its venue. Nothing runs in the browser.

| Path | Where | How the figures follow |
|---|---|---|
| PWA "Delete Session" after the undo window | `diaryService.deleteSession` — direct `fishing_sessions` delete as the user | cascade → trigger |
| PWA rollback of a session that failed to start | `DiaryNew.tsx` ≈ line 381 — direct delete | cascade → trigger (never has a summary) |
| `admin-purge-test-data` | deletes `session_summaries`, then `fishing_sessions`, service role | trigger; fixture pairs are skipped (271) |
| Account deletion | `fishing_sessions.user_id → auth.users ON DELETE CASCADE` | cascade → cascade → trigger |
| A migration or SQL fix (as in 276 and 277) | — | cascade → trigger |

Not a session delete: `delete-diary-events` deletes events only (it reads `fishing_sessions` for
the ownership check). The phone has no session-delete function: `upload-diary-sessions` /
`diary_upload_sessions` only refuse rows that are tombstoned; they do not delete. A tombstone by
itself is only written by the delete trigger of 272, i.e. after one of the paths above.

**Not covered, unchanged by this prompt:** deleting or editing a *catch* of a finished session
does not rebuild the session's summary (the PWA does not call `compute-session-summary` there), so
the figures follow only at the next recompute of that session. Task 4 gives the way to do that.

## Task 4 — `batch-recompute {"session_ids": [...]}`

Admin gate unchanged. `session_ids` must be an array of strings (else `400`). Ids are trimmed and
de-duplicated, then at most 200 are taken (`Math.min`). Each is recomputed through
`writeSessionSummary` whether or not it has a summary. Not a uuid → `errors` "Not a session id";
no such session → `errors` "Session not found"; both still `200`. A session with no owner is
skipped (`skipped_no_owner`, 275). A session now at Home / no venue counts in `skipped_no_venue`
and, if it had a summary, in the new `summaries_deleted`. New response fields in this mode:
`session_ids: true, requested, taken, not_taken, summaries_deleted`. `dry_run: true` with
`session_ids` only reports `requested / taken / found / errors`. Without `session_ids` the
function selects and reports exactly as before.

## Task 5 — data

- `fishing_type = 'Bank'` on `54fafdb4…` and `e23c4b15…`: 2 rows. `edited_at` still
  `2026-12-08 17:19:12.088935+00` on both.
- **`DROP TABLE _bak_277_bain_sessions`: NOT DONE.** The migration tool refused it ("Dropping a
  table may break existing clients"; the project's "Execute backward incompatible database
  migrations" permission is "Never allow"). The table is still there, still closed to anon and
  authenticated, now with a `DEPRECATED (278)` comment. The owner can allow it in Settings → Agent
  permissions and ask again; the same applies to `_bak_276_*` and the older `_bak_*` tables.

## Verify

Under 271 a fixture user or venue has no figures at all, and the prompt's other option (a
throwaway non-fixture venue) still needs a non-fixture user, i.e. a real account. So the checks
are split: **figures** in the database suite, with a made-up angler id and made-up venues
(`ZZ-278-A/B/C`), every write rolled back (SQLSTATE `Z0278`); **the functions** live, as the
Lovable test login at the two Lovable test venues.

Database suite (migration 0027, passed):

| # | Step | Before → after |
|---|---|---|
| 1 | summary inserted at A (4 h, 3 fish) | A: no rows → angler 1 session / 3 fish / rate 3 / 0.75 per h, technique stats as the old code gives; venue 1 session, 1 angler, range `2026-12-01 to 2026-12-01` |
| 1 | summary moved A → B | A: angler row and venue row **gone**; B: both exist, 1 session |
| 2 | summary deleted (the Home case) | B: both rows **gone** |
| — | three sessions at A | angler 3 / 4 fish / 9.5 h / 1.33 / 0.42, `general_ability` 1; venue mean 1.33 / 0.42 |
| 3 | one **session** deleted | summary gone by cascade; angler 2 sessions / 1 fish / 0.5; venue 2 sessions, mean NULL |
| 3 | last two sessions deleted | A: both rows **gone** |
| — | venue row holding `total_reports = 5` | kept, diary columns 0 / NULL |
| — | fixture user at A; made-up angler at `LOVABLE-TEST-SW` | no rows; direct calls answer `test_fixture` |

Live, 18:10 UTC (session at Lovable Test Stillwater with one catch, the Lovable test login):

1. `compute-session-summary` at Stillwater → 200, summary `LOVABLE-TEST-SW`. Renamed to Lovable
   Test River → 200 with `previous_venue_id: LOVABLE-TEST-SW`, the same summary now `LOVABLE-TEST-RV`.
2. Renamed to Home → **204**, summary row gone. The same through `batch-recompute`:
   `processed 0, skipped_no_venue 1, summaries_deleted 1`.
3. Deletes: direct delete as the user (the PWA's path) → 200, summary gone. A second session,
   then `admin-purge-test-data` → `session_summaries 1, fishing_sessions 1`, nothing left.
4. `batch-recompute {"session_ids":[one with a summary]}` → `processed 1`. 201 ids →
   `requested 201, taken 200, not_taken 1`. Unknown id and `"nope"` → 200, both in `errors`. No
   secret → 401; anon key as Bearer → 401; wrong secret → 401; the test login's token → 403. Plain
   dry run → the usual shape (`needs_compute 12`, all Home).
5. `fishing_type` → `Bank`, `Bank`; `edited_at` unchanged. **Pass.**
6. `_bak_277_bain_sessions` → **still exists. Fail** (see Task 5).
7. Real figures, before and after everything above: `venue_stats` 12 → 12, `angler_venue_stats`
   8 → 8, `session_summaries` 40 → 40; md5 over every row of both figure tables (including
   `updated_at`) identical. `LS-BAIN`, before and after, byte for byte:
   - `venue_stats`: 5 diary sessions, 1 angler, mean 0.60, 0.07 fish/hour, `2026-06-08 to 2026-06-12`, updated 2026-12-08T17:20:16.036.
   - `angler_venue_stats`: 5 sessions, 3 fish, 41.7 h, rate 0.60, 0.07 fish/hour, ability 1.00, Nymph 0.97 / 1 / 1.03 (4), Unknown 0.03 / 0 / 0 (1), last 2026-06-12, updated 2026-12-08T17:20:15.746.

101/101 tests pass. New: `src/lib/sessionSummaryWrite.test.ts` (10: first summary, move, Home,
no venue, Home with no summary, test session; `session_ids` absent, 201 → 200, bad id, not a list).
`practiceSessionVenue.test.ts` now imports the rule from the shared file.

## Not checked

- Figures appearing and disappearing **through the live functions** for a real angler: not
  possible without a real account (271). The database suite covers the figures; the live run
  covers the summary moving and going.
- The trigger's warning path (a recompute that fails): not forced.
- Account deletion: not run.

## For master / the owner

- **Five `venue_stats` rows have no session behind them**: ids `5428149d…`, `a3bf4a9d…`,
  `aa53eea7…`, `d1f0c592…`, `f2a7869a…` (old uuid-style venue ids, written 2026-02-22; one shows
  978 diary sessions and 101 anglers). The new rule would remove each the first time it is
  recomputed; nothing recomputes them, so they stay. I left them. Say if they should go.
- **The 13 "Unknown" April–May summaries counted at Grafham** (owner, 270: "leave them
  counting"): their sessions resolve to no venue, so naming one in `session_ids`, or ending one
  again, now **deletes** its summary and it stops counting. Nothing does that today.
- The live run left the Lovable test login two more rows in `diary_tombstones` (4 in all): one
  from the direct delete, one from the purge. The purge does not clear tombstones.
- Master's `pull_diary.py --dry-run` should see no changed session from this prompt except
  `fishing_type` on the two Bain sessions, which master already has as `Bank`.
