# 281 response — PWA: rod set-ups as a tree; a session's set-up read from its events

**Applied:** 2026-12-08, 21:14–21:30 UTC. `src/` only: no SQL, no edge function. Build OK,
117/117 tests pass. **Not published. Do not Publish (Update) until master has run
`apply_rod_tree` for every user** — the wizard and the set-ups page no longer read
`user_presets` / `user_rod_setups`, so an unmigrated angler would see an empty tree.

## Files

| File | Change |
|---|---|
| `src/services/rodTree.ts` (new) | Task 1. The only code that touches `angler_lines` / `angler_rigs`. |
| `src/services/rodTree.test.ts` (new) | 16 tests (Verify 3 and 4, tree order, session-end write-back). |
| `src/services/diaryService.ts` | Task 4: `setupFromEvents` (pure) and `getCurrentSetup(sessionId, rodIndex, prefetchedEvents?, at?)`. |
| `src/components/diary/setup/ChooserView.tsx` | Task 2: rewritten (tree, "Same as last time"). |
| `src/components/diary/setup/SetupWizard.tsx` | Task 2: loads `loadTree`; `WizardCommit.anglerLineId` / `anglerRigId`. |
| `src/components/diary/setup/presetSchema.ts` | `PresetRow`, `readPresetRod`, `isPresetRow` removed (nothing uses them). |
| `src/components/diary/setup/SaveRigPromptDialog.tsx` | Task 3 texts. |
| `src/pages/DiaryNew.tsx` | Task 3: links on the `session_rods` insert; `saveToTree` replaces the `user_presets` insert. |
| `src/components/diary/ChangeFlow.tsx` | Task 5: `session_rods` update and its toasts removed. |
| `src/components/diary/CatchFlow.tsx` | Task 5: set-up from `getCurrentSetup`; step 4, `rodPersisted`, `sizeEdited` removed. |
| `src/components/diary/ActiveSessionShell.tsx` | Task 5 (end-confirm line) and Task 6 (`keepLastFliesOnRigs`). |
| `src/components/diary/RodPickerSheet.tsx` | Task 5: subtitle line and style from the rod's events. |
| `src/pages/DiarySetups.tsx` | Task 7: rewritten, title "Rod set-ups". |

## How each task was built (where it is not word for word)

- **Task 1.** Every database function throws a `RodTreeError` (message + Postgres code); no
  `.catch(() => null)`. Callers toast it and `logEvent("error", …)`. Extras in the same file,
  all pure: `groupTree`, `sameLine`, `rigFlies`, `setupFliesToCast`, the label helpers, and
  `rigWriteBacks` (Task 6's decision). Lengths and strengths are compared at one decimal (the
  columns are `numeric(4,1)`). `retireRig` / `retireLines` check that every row was updated.
  `undoRetire` goes row by row, so one clash does not stop the others; any clash is reported
  as "stays deleted". A line insert that hits `23505` (made a moment ago on the phone or another
  tab) re-reads and uses the existing line.
- **Task 2.** "A level with a single entry … pre-selected" is built as: the level is shown and
  its one entry is highlighted; it still takes the tap. A picked rig with some flies missing opens
  the wizard on the flies step. **Added rule:** if the angler then edits rod, line, leader, fly
  count or style away from the picked rig, at Start it is treated as a new set-up (links null,
  save prompt shown, `wizard.picked_rig_edited` logged). Without this the session would link to
  a rig it does not match. A picked rig keeps its own length and line even when the wizard would
  not offer them (the weight/length clamps are skipped while the rig is picked).
- **Task 3.** As written. A failed save or link shows "Session started, but the rig wasn't
  saved: …" and logs `rod_tree_save`; the session stays.
- **Task 4.** As written. Two choices: (a) with `at`, an event with **no time** (274) is left
  out; without `at` it counts and sorts last. (b) only this rod's row is the start; the old
  fallback to "the active row, else the first row" is gone, so rod 1 never starts from rod 0's
  values. A failed read of the starting row is logged (`current_setup_rod_row`) and the events
  still give the set-up, as before.
- **Task 5.** `RodPickerSheet` uses `setupFromEvents` on the rows and events it already has
  (same code as `getCurrentSetup`, no extra request per rod).
- **Task 6.** Runs after `endSession` succeeds, not awaited. Logs `rig.last_flies_saved` /
  `rig.last_flies_skipped` (`key`: the `change_to` key, or `no_flies`). It reads the session's
  events fresh, so queued events that have synced are included.
- **Task 7.** Uses TanStack Query (`["rod-tree", userId]`). A line with no rigs asks "Delete
  line ‘X’?" (no "and its 0 rigs").

## Verify

1. `git grep -n "user_presets\|user_rod_setups" -- src` → only `src/integrations/supabase/types.ts`.
2. `from("session_rods"` in `src`: reads in `diaryService.ts`, `RodPickerSheet.tsx`,
   `ActiveSessionShell.tsx` (two reads); writes only in `DiaryNew.tsx` (insert, the link update,
   the rollback delete). No `update` in `ChangeFlow` / `CatchFlow`.
3. `getCurrentSetup` tests (on `setupFromEvents`): starting row with no events; a change on rod 1
   does not change rod 0; an event with no `rod_index` is rod 0; `at` before a change gives the
   old set-up, `at` equal to it the new; a correction change with only `fly_pattern` leaves the
   catch event's cast; droppers from the newest `change_to.droppers`, else the row.
4. `rigToSetup` (phone shape incl. `displayName` and a string `hookSize`; PWA shape; positions
   outside the fly count and nameless entries dropped; weight 0 accepted), `sameRig` (flies and
   name ignored, style case and spaces ignored, null equals null, each leader field and fly count
   distinguishes), `sameLine`, tree order, `lastUsedRig`, `rigWriteBacks`.
5. In the preview, signed in as the Lovable test login at Lovable Test Stillwater
   (`/tmp/browser/v281`, `/tmp/browser/v281b`; all rows purged afterwards):

   | Step | Result |
   |---|---|
   | Empty tree | Chooser skipped, wizard opens. |
   | Save a rig from the wizard (7#, 9ft, Floating, Buzzer, 2 flies, flies not kept) | 1 line "Floating", 1 rig "Check rig A", `last_flies` null; the session's `session_rods` row carries both ids. |
   | End that session | Rig's `last_flies` = `{ point: Brass Black Diawl Bach #12, top: Brass Black Buzzer #16 }` (Task 6). |
   | Start again | "Same as last time" shows `7# · 9ft · Floating · Check rig A` and the flies; one tap starts the session, rod linked to the rig, flies on the cast. |
   | Same set-up, other flies, saved under another name | Toast "Saved to your rig ‘Check rig A’"; still 1 rig; `last_flies` now Cormorant / Blob. |
   | Same line, style Lure | Second rig on the same line. |
   | Set-ups page: delete line "Floating" | Question "Delete line ‘Floating’ and its 2 rigs?"; list empty; line and both rigs share one `retired_at`. |
   | Undo | Both rigs back, `retired_at` null on all three rows. |
   | Rename a rig to an existing name | "There is already one called that here" (409 from the database). |
   | Rename, delete a rig, weight-level question | "Renamed B"; gone; "Delete all 7# rods: 1 line and 1 rig?". |
   | In a session: change the point fly | Session screen shows the new fly; `session_rods` row byte-identical to its start. |
   | Log a catch | Catch screen shows the changed fly; catch event's `fly_pattern` and `flies_on_cast` carry it; row still identical. |
   | Change line to Intermediate, reload | Session screen shows Intermediate and the new fly after the reload; row still identical. |
   | End that session | End-confirm shows Intermediate; the rig keeps its earlier last flies (line was changed → skipped). |

## Not checked

- A rig made by the phone (phone fly shape, weights 0 or 13–15, lengths off the 6-inch grid)
  in the browser: unit tests only.
- Two rods in one session in the browser (the PWA cannot add a second rod; findings F5): unit
  tests only.
- Rod-level delete confirmed, an Undo that clashes, load-error card, failure toasts: built, not
  exercised.
- Offline: opening the catch screen offline still fails as before (it reads the events).

## For master / the owner

- **Old sessions.** Before 281 a change rewrote `session_rods`, so for sessions recorded before
  this release the "starting row" is really the last state. "Now" reads the same; an `at` earlier
  than the first event of such a session returns that last state, not the true start.
- **Settings still says "Preset rigs — Manage saved rigs (rod + line + leader)"** for the link to
  this page (the prompt said links stay). Say if the label should change to "Rod set-ups".
- **`admin-purge-test-data` still does not cover the tree** (280). I removed my test lines through
  the owner delete policy. Each check session left the usual tombstones on the test login.
- **No `AGENTS.md` rule added** (the file is over its size budget). The two rules that matter:
  only `src/services/rodTree.ts` touches the tree tables; `session_rods` is written only at
  session start and read through `getCurrentSetup` / `setupFromEvents`. The owner's rules are
  saved in project memory (`features/rod-setup-tree.md`), including "don't publish before the
  migration".
