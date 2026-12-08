# 272 — response: diary sessions, the last edit wins

**Applied:** 2026-12-08, 08:28–08:35 UTC. Migrations `drizzle/migrations/0019_diary_last_edit_wins.sql`
(schema, triggers, functions) and `0020_diary_last_edit_wins_checks.sql` (regression suite, rolls
back its own writes; copy kept at `supabase/tests/272_diary_last_edit_wins.sql`).
Deployed: `upload-diary-sessions`, `upload-diary-events`, `admin-dump-diary`.
Client changes (Tasks 5 and 6) are in the preview; **the published site needs Update**.

## Differences from the prompt (read these first)

1. **`diary_tombstones.id` and `.session_id` are `uuid`, not `text`.** `fishing_sessions.id`,
   `session_events.id` and `session_events.session_id` are `uuid` in this database, not text UUIDs.
   They come back as strings in JSON, so `pull_diary.py` sees no difference.
2. **A session with no owner leaves no tombstone.** `fishing_sessions.user_id` is nullable and
   45,089 rows (the passport returns) have none, while `diary_tombstones.user_id` is `NOT NULL`.
   The delete triggers skip a session whose `user_id` is NULL, and an event whose session's
   `user_id` is NULL. Without this, deleting a passport row would fail, and a master reload of
   passport rows under the same ids would be refused as `deleted`.
3. **A row uploaded without `id`** (admin-secret path only; the user path already requires one) is
   given an id inside the SQL function, as the column default did before.
4. **`upload-diary-events`, user path:** an event whose session does not exist used to get
   `403 not your session`. Now, if the caller has a `session` tombstone for that id, the request is
   let through and the event comes back `skipped` / `session_deleted`. A session that exists and
   is someone else's, or one with no tombstone of the caller's, is still `403`.
5. **`upload-diary-sessions`:** the SQL update also requires `user_id = caller` on the user path,
   on top of the existing lookup, so two uploads racing cannot write onto another user's row.
6. **`edited_at` equal to the tombstone's `deleted_at`** is skipped (`deleted`): only a later edit
   restores a row, as the table says.

## Task 1 — `edited_at`

- `fishing_sessions.edited_at`, `session_events.edited_at`: `timestamptz`, nullable, no backfill.
- Function `diary_stamp_edited_at()`; triggers `trg_272_fishing_sessions_edited_at` and
  `trg_272_session_events_edited_at`, `BEFORE INSERT OR UPDATE … FOR EACH ROW`. They set
  `NEW.edited_at = now()` only when `auth.uid() IS NOT NULL` and the write did not set it.
- Every edge function that writes these two tables uses the service-role client
  (`poll-session-weather`, `upload-diary-*`, `delete-diary-events`, `upload-diary-trail`,
  `submit-notable-fish`, `batch-recompute`, `generate-venue-cards`), so none of them stamps.
- **Note for the phone:** every PWA write stamps, including the ones made while a session is being
  recorded live in the PWA. A session recorded in the PWA therefore always has `edited_at` set.

## Task 2 — tombstones

- `diary_tombstones` as specified (types as in difference 1), index `diary_tombstones_user_deleted`,
  RLS on, policy `owner reads own diary_tombstones` (`SELECT`, `authenticated`).
  Grants: `authenticated` SELECT only; `service_role` ALL; `anon` and `PUBLIC` nothing.
- `diary_tombstone_session()` / `diary_tombstone_event()` (`SECURITY DEFINER`, `search_path =
  public`, EXECUTE revoked from PUBLIC, anon, authenticated); triggers
  `trg_272_fishing_sessions_tombstone` and `trg_272_session_events_tombstone`, `AFTER DELETE`.
  The event trigger writes nothing when the event's session row is already gone (cascade).

## Task 3 — upload functions

- `diary_upload_sessions(p_rows jsonb, p_user uuid DEFAULT NULL)` and `diary_upload_events(p_rows
  jsonb)`: `SECURITY DEFINER`, EXECUTE for `service_role` only. Helper `_diary_upload_prepare(jsonb)`
  (ids for rows without one; the 5-minute clock rule).
- Rows are grouped by their exact key set (249's "write only what was sent"). For each group one
  statement does the tombstone test, the `INSERT … ON CONFLICT (id) DO UPDATE SET <sent keys> WHERE
  <stored>.edited_at IS NULL OR (EXCLUDED.edited_at IS NOT NULL AND EXCLUDED.edited_at >
  <stored>.edited_at)`, and removes the tombstone of every row it wrote. The `SET` list is built
  with `format('%I')` from keys checked against `information_schema.columns`; a key that is not a
  column raises `42703` (→ `500 upload failed`, as PostgREST did before).
- Both edge functions keep their gate, the 246 checks and the 249 constraint message, and call the
  SQL function once. Response: `200 { inserted, skipped: [{ id, reason }], failed: 0 }`.
- `delete-diary-events`: **unchanged**. Checked live: its delete left an `event` tombstone.

## Task 4 — `admin-dump-diary`

`diary_tombstones` added to `ALLOWED_TABLES`; ordered by `id`, then `kind`; optional `since`
(`deleted_at >= since`; a value that is not a timestamp → `400`). `edited_at` comes back on
`fishing_sessions` and `session_events` because the dump selects `*` (seen in the types; the live
dump was not paged far enough to reach the test rows).

## Task 5 — offline queue

`src/lib/pendingWriteQueue.ts`: `enqueue` records `edited_at` (the time it was queued, which is the
moment the user's write failed), and `flushQueue` sends `payloadToSend(item)` = payload plus
`edited_at` (older queued items fall back to `queued_at`).

## Task 6 — the warning

`user_preferences.hide_edit_sync_warning boolean NOT NULL DEFAULT false`. The table had **0 rows**
and the PWA did not use it before; "Don't show again" upserts `{ user_id, hide_edit_sync_warning:
true }` on `user_id`, every other column taking its default.

`src/components/diary/EditSyncWarning.tsx` (`useEditSyncWarning`), rule in
`src/lib/editSyncWarning.ts`. Entry points, all in `src/pages/DiaryEntry.tsx` (the saved-session
view; a live session renders `ActiveSessionShell` instead and never reaches them):

| Entry point | Button |
|---|---|
| add an event | "Add catch" |
| edit an event | "Edit" on a catch |
| delete an event | "Delete" on a catch |
| delete the session | "Delete Session" (the warning comes first, then the existing confirm) |

There is **no** "edit the session's details" screen for a saved session in the PWA, so nothing was
attached for that. The dialog is shown when the button is tapped, before the editor or the delete
starts. OK is remembered per session until the page is left. If the preference cannot be read, the
dialog is shown.

## Verify

SQL suite (`0020`, as `fishtest_ci` `04730c73-…`, all writes rolled back) — **passed**:

| # | Check | Result |
|---|---|---|
| 1 | columns, table, default; anon no SELECT; authenticated SELECT only; upload functions service-role only | pass. Anon REST read of `diary_tombstones` → `401 42501` |
| 2 | user UPDATE (JWT `sub` set) stamps `edited_at`; a system UPDATE does not; a sent `edited_at` is kept | pass |
| 3 | no `edited_at` → `stale`, row unchanged; 1 min before → `stale`; equal → skipped; 1 min after → written | pass |
| 4 | stored NULL is overwritten by an upload without `edited_at`; a row with fewer keys leaves the others | pass |
| 5 | event delete → tombstone; re-upload → `deleted`; `edited_at` = delete time → skipped; later → inserted, tombstone gone | pass |
| 6 | `edited_at` one day ahead stored as `now()` | pass |
| 7 | session delete → 1 `session` tombstone, 0 `event`; re-upload → `deleted` / `session_deleted`; later session edit restores it and its events then insert | pass |
| — | ownerless (passport) session delete → no tombstone; unknown key → `42703` | pass |

Live, through the deployed functions with `X-Admin-Secret`, session `45d768e3-…` and event
`6a75be42-…` for `fishtest_ci` at `TEST-TOUR` (08:33 UTC): 3, 4, 5 and 7 returned the same results
(`stale`, `stale`, written; `deleted`, then inserted and tombstone gone; `deleted` and
`session_deleted`). 6 returned `200`; the stored value was seen as `08:35:15` at `08:33:22`, which
is the later "+2 min" upload, so the one-day case itself is proven only by the SQL suite.
The session was deleted with SQL and its tombstone removed: **nothing of this check remains.**

8. No credentials, anon key and wrong secret → `401` on both upload functions.

**Not run:**
- the **user-JWT path** of both upload functions (no signed-in preview user was available), so
  difference 4 is untested live;
- Verify 1's "`fishtest_ci` reads only its own rows" through PostgREST (policy and grants checked
  in the catalogue only);
- Verify 9, the dialog in the browser (owner).

## Seen, not mine

`diary_tombstones` holds three rows for `fishtest_ci` from 08:31:08–08:31:28 UTC (sessions
`3e44f96a-…`, `3d72a32c-…`, event `cb8109de-…`). They were written by deletes on the test account
just after the triggers went live; I left them.

## Tests

`src/lib/editSyncWarning.test.ts` (6): when the warning is due; the queued write's `edited_at`.

## Rollback

As in the prompt. The four triggers are the `trg_272_*` names above. Redeploying the pre-272
upload functions restores plain upserts; `diary_upload_*` can stay unused.
