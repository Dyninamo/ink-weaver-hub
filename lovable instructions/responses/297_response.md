# 297 — response (applied 2026-12-09)

**Status:** database change applied (migration `0045_reject_venue_undo_and_unlisted_venue_guards`);
`admin-update-venue-requests`, `request-venue`, `send-venue-report`, `find-venue-email` and
`admin-dump-diary` deployed. No screen changed, so nothing to publish. Test rows purged: 0 `UR-` venues,
696 venues, 0 reject / undo log rows.

## Task 1 — `reject_venue` / `undo_reject_venue`
As written. Both SECURITY DEFINER, `search_path = public`, EXECUTE revoked from PUBLIC, anon,
authenticated and granted to service_role only. `venue_merge_log.action` CHECK is now
`('merge','retire','reject','undo_reject')`.

- `reject_venue(p_venue, p_reason, p_dry_run default true)`: bad reason, unknown venue, or a venue whose
  `lifecycle` is not `provisional` / `rejected` raise `invalid_parameter_value` (the function answers 400).
  For each row of `venue_reference_columns()`: nullable column → set NULL, recorded as
  `{table, column, pk}` (`pk` is an object of the primary-key columns); NOT NULL → row deleted, recorded
  as `{table, column, row}`. `not_a_fishery` deletes the venue and records `venue_row`; the other two
  set `lifecycle = 'rejected'`. Report: `{action, venue, name, reason, dry_run, lifecycle_before, nulled,
  deleted, venue_row?, log_id?}`; the log row's `details` is the same without `log_id`. Dry run is 253's
  pattern (do it, roll back, no log row).
- `undo_reject_venue(p_log_id, p_dry_run default true)`: the row must be a `reject` and have no
  `undo_reject` whose `details.undoes` names it. Venue row put back if it was deleted, `lifecycle` set to
  `provisional`, deleted rows re-inserted, nulled columns set back **only where still NULL**. Report:
  `{action, undoes, venue, dry_run, venue_row_restored, rows_restored, links_restored, skipped, log_id?}`.
- New helper `_venue_reinsert(table, row)` (service role only): inserts a recorded row with every
  column except generated ones (`stocking_events.size_band` is generated), `ON CONFLICT DO NOTHING`. A
  row whose key is already there is listed in `skipped`, not overwritten.
- `admin-update-venue-requests`: a body with `action` is one of the two actions (admin gate unchanged);
  `dry_run` is true unless sent as `false`; unknown fields, a bad reason or a non-integer `log_id` → 400.
  A body without `action` behaves as in 296.

What the reference columns mean in practice (all 18 columns of `venue_reference_columns()`):

| Nullable → set NULL | NOT NULL → row deleted (full row kept in the log) |
|---|---|
| `fishing_sessions`, `leaderboard_entries`, `notable_fish`, `social_cards`, `user_queries` (`venue_id`), `user_profiles.home_venue_id` | `angler_venue_stats`, `session_summaries`, `session_venue_map`, `stocking_events`, `user_venue_favourites`, `user_venue_history`, `user_venue_submissions`, `venue_affiliations`, `venue_daily_cards`, `venue_email_searches`, `venue_outreach`, `venue_stats` |

Things to know:
- **A session's summary is deleted** by a reject (`session_summaries.venue_id` is NOT NULL) and put back
  by the undo; the session then counts nowhere, like a Home session. 278's triggers recompute the figures
  on both, so `angler_venue_stats` / `venue_stats` follow.
- `venue_requests` (`venue_id`, `provisional_venue_id`) and `venue_aliases` are **not** in
  `venue_reference_columns()`, so a reject leaves them as they are; master sets the requests' status
  through the 296 update path.
- A nulled `fishing_sessions` row gets a new `updated_at` (its trigger); `edited_at` is not stamped
  (system write). Everything else compares equal after the undo.
- Rollback: the previous definition of the constraint changed in Task 5 was
  `FOREIGN KEY (user_id) REFERENCES user_profiles(id) ON DELETE CASCADE`.

## Task 2 — no unlisted id on rows other anglers read
`public.guard_unlisted_venue_id()` (SECURITY DEFINER, EXECUTE revoked from everyone) and trigger
`trg_297_guard_unlisted_venue` `BEFORE INSERT OR UPDATE OF venue_id` on the three tables. A venue that
exists and is not `active` / `dormant`:

| Table | `venue_id` | What happens |
|---|---|---|
| `leaderboard_entries` | nullable | stored with NULL |
| `social_cards` | nullable | stored with NULL |
| `venue_daily_cards` | NOT NULL | row skipped, NOTICE raised |

Writers found: `leaderboard_entries` — `submit-notable-fish` only. `social_cards` —
`ShareSessionDialog.tsx` (insert); `GroupSettings.tsx` deletes, `GroupDetail.tsx` reads.
`venue_daily_cards` — `generate-venue-cards` only (`VenueFeedTab.tsx` reads). Purge and dump aside,
nothing else names them. Rows carrying a non-listed id today: **0 / 0 / 0** (and there were no
non-active venues at all before the checks).

## Task 3 — no saved email on an unlisted venue
`send-venue-report` reads `lifecycle` with the existing lookup and saves the override only when it is
`active`; otherwise it logs `[send-venue-report] override not saved: venue not listed` and still uses
the typed address for that report. `find-venue-email` does write `venues_new` (the scraped address):
same check, log `[find-venue-email] email not saved: venue not listed`; the search row is still marked
found and the address is still returned.

## Task 4 — test-only provisional venues
`public.is_test_only_venue(venue_id)` as specified (true when the venue has at least one request and
every requester is a `test_fixtures` user; a request with no user counts as real), plus
`public.test_only_venue_ids()` so `request-venue` makes one call. Both service role only.
`request-venue`: a caller who is not a fixture user is not offered those venues in step 4 and gets 404
on `confirm_venue_id` for one; a fixture user is unaffected. The filter is `withoutTestOnly` in
`candidates.ts` (pure), with the Vitest case asked for.

## Task 5 — deleted account
`venue_requests.user_id` is nullable and references **`public.user_profiles(id)`**, not `auth.users`
(295: the platform does not allow app tables to reference `auth.users`; the profile row goes with the
account). The key is now `ON DELETE SET NULL`. The caps trigger returns at once for a NULL `user_id`
(first line of `venue_requests_enforce_caps`). The row keeps its name, position and `user_notes`.

## Task 6
`venues_new` added to `admin-dump-diary` (`ORDER_KEYS.venues_new = ["venue_id"]`). Positions are
`double precision` since 290, so `*` returns them in full.

## Verify
1. `admin-update-venue-requests` with `reject_venue`: no auth 401, wrong secret 401 (test login 403).
   `rpc/reject_venue`, `rpc/undo_reject_venue`, `rpc/is_test_only_venue`, `rpc/test_only_venue_ids`:
   anon 401 and signed-in 403, all `42501`. **Pass.**
2. As the Lovable test login: `request-venue` (`force_new`) → `UR-518692ec`, one ended session filed
   under it with a summary, one favourite. **Pass:**
   - dry run → `nulled: fishing_sessions.venue_id`; `deleted: session_summaries, user_venue_favourites`;
     `venue_row` present; no `log_id`; session, summary, favourite and venue byte-identical afterwards.
   - real run → session `venue_id` NULL with `venue_name` "Lovable297 Tarn", summary, favourite and venue
     gone, one log row.
   - undo dry run → nothing changed; undo → `rows_restored 2, links_restored 1, skipped []`; session
     (less `updated_at`), summary, favourite and venue rows equal to before, column for column. A second
     undo of the same log row → 400 "already undone".
   - `do_not_list` → venue kept with `lifecycle 'rejected'` (the requester no longer sees it; the dump
     does); undo → back to `provisional`, all rows as before.
   - In the migration's own checks: a session re-filed elsewhere between reject and undo is left alone
     and listed in `skipped`.
3. **Partly.** In the migration's checks (rolled into 0045, also `supabase/tests/297_reject_venue.sql`):
   `social_cards` insert and update with the provisional id → NULL, with a listed id → unchanged;
   `venue_daily_cards` with the provisional id → no row, with a listed id → stored. **Not run on
   `leaderboard_entries` itself** (a row needs a real `notable_fish`); it has the same trigger function
   and a nullable column.
4. `send-venue-report` with `email_override` on the test venue → `contact_email` still NULL, log line
   present. **Pass.** No email was sent: a temporary `opted_out` row for that venue stopped the function
   after the save step (removed afterwards).
5. `is_test_only_venue('<UR id>')` true; `'LOVABLE-TEST-SW'` false; false once a request with no user
   is added (migration checks). Vitest: real caller not offered, test caller offered. Test login near
   the venue, same name → offered (`UR-518692ec`, reason `name`). **Pass.**
6. `admin-dump-diary?table=venues_new` → 200, 697 rows including the `UR-` row (seen with
   `lifecycle 'rejected'`); anon → 401. **Pass.**
7. Purge (`lovable`): `session_summaries 2, user_venue_favourites 1, venue_requests 1,
   fishing_sessions 3, venues_new 1` (includes 298's two sessions). The four reject / undo log rows and
   the temporary outreach row were removed by hand. Left: 0 `UR-` venues, 696 venues.

Vitest 179 / 179 (24 files).

## For Claude
- `admin-purge-test-data` does not remove `venue_merge_log` or `venue_outreach` rows for a test venue.
- An undo re-inserts `session_summaries`, which fires 278's recompute; if a figures row for the same
  angler and venue was recomputed first, the recorded one is listed in `skipped` rather than replacing it.
- `reject_venue` on an already `rejected` venue is allowed (it re-runs the unlinking and logs again).
- Five real requests are in `venue_requests`, all from one account's phone at 16:43 UTC today, `pending`:
  "May" and four "Upland Llyns Summer". They look like queued advice labels, not waters. Not touched.
