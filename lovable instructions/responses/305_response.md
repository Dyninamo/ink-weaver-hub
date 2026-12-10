# 305 response — rig chooser: last three rigs on top; using a rig is not an edit

**Date:** 2026-12-10
**Status:** applied. Task 2's database part (migration `0048`) is **live** (one backend serves preview and the published app). Task 1 (the chooser) and the two client updates of Task 2 are **in the preview only** until Publish → Update.
**Checked as:** the Lovable test login (`lovable-test@itscatching.uk`) at `LOVABLE-TEST-SW`; session purged and the test lines/rigs deleted afterwards (the login had no rigs before and has none now).

## Report (read before changing anything)

### 1. Where the PWA picks a set-up

| Place | How | Opens `ChooserView`? |
|---|---|---|
| Start a session: `DiaryNew` → "Build your rig" → `SetupWizard` (mode `choose`) | the only chooser | **yes** |
| Set up a rod | the same `SetupWizard` in `DiaryNew`; there is no other entry | yes (same place) |
| Add a rod mid-session | **does not exist in the PWA.** `DiaryNew` writes one `session_rods` row (`rod_index: 0`). `ActiveSessionShell` only switches between rods the session already has (rows that came from the phone); it picks no set-up. | n/a |
| `ChangeFlow` (mid-session change) | changes style / line / leader / droppers / flies on the active rod and writes a change event; it does not pick a saved rig | n/a |
| `DiarySetups` (Settings tree) | rename / delete / undo only | n/a (out of scope) |

So nothing picks a set-up without `ChooserView`; the last bullet of Task 1 needed no change.

### 2. Writes to `angler_rigs` / `angler_lines` in `src/` (all in `src/services/rodTree.ts`)

| Function | Table | Columns set (before 305) | After 305 |
|---|---|---|---|
| `saveToTree` – new line | `angler_lines` insert | `user_id, rod_weight, rod_length_ft, line_profile, name` | same |
| `saveToTree` – matching rig exists | `angler_rigs` update | `last_used_at, updated_at` (+ `last_flies, last_flies_at` when flies are kept) | **same (not changed, see "For Claude")** |
| `saveToTree` – new rig | `angler_rigs` insert | `user_id, line_id, name, leader_id, leader_material, leader_length_ft, leader_strength_lb, fly_count, style, last_used_at` (+ `last_flies, last_flies_at`) | same |
| `markRigUsed` | `angler_rigs` update | `last_used_at, updated_at` | **`last_used_at`** |
| `writeBackLastFlies` | `angler_rigs` update | `last_flies, last_flies_at, updated_at` | **`last_flies, last_flies_at`** |
| `renameNode` | either, update | `name, updated_at` | same |
| `retireRig` | `angler_rigs` update | `retired_at, updated_at` | same |
| `retireLines` | `angler_lines` update | `retired_at, updated_at` (the 280 trigger retires the line's rigs) | same |
| `undoRetire` | both, update | `retired_at = null, updated_at` | same |

Callers: `SetupWizard` (`markRigUsed`, `saveToTree`), `ActiveSessionShell` at session end (`writeBackLastFlies`), `DiarySetups` (rename / retire / undo). No other file writes these tables.

## Task 1 — done

- `recentRigs(tree, n = 3)` in `src/services/rodTree.ts`, beside `lastUsedRig`: live rigs with a `last_used_at`, newest first, each with its line. Ties keep tree order.
- `ChooserView`: a "Last used" part with up to three rows above the tree; not shown when no rig has been used. Each row is one tap (`onPickExisting(line, rig)`), shows `rigPathLabel` and `lastFliesLabel` ("No flies kept" when the rig has none). The newest keeps the primary style and the "Same as last time" title; the other two are plain cards titled with the rig name. The tree below is unchanged.
- `lastUsedRig` is kept (still exported and tested); the chooser no longer calls it.

## Task 2 — done

- `markRigUsed` sends `last_used_at` only; `writeBackLastFlies` sends `last_flies` and `last_flies_at` only.
- Migration `0048_305_rig_use_is_not_an_edit`: `public.rig_touch_updated_at()` exactly as in the prompt (not `SECURITY DEFINER`, so no grants to change); `trg_angler_rigs_touch` dropped and re-created on it. `angler_lines` keeps `touch_updated_at_if_unset`.
- Regression check `supabase/tests/305_rig_use_is_not_an_edit.sql`, run inside the migration and rolled back.

## Verification

| # | Check | Result |
|---|---|---|
| 1 | Report items 1–2 | answered above |
| 2 | `rodTree.test.ts` with the new `recentRigs` tests (four used → newest three in order across two lines; retired and never-used left out; none used → empty; `n` honoured) | **pass**, 19 tests in the file; whole suite 196/196; build OK |
| 3 | Test login with four used rigs on two lines, plus one never used and one retired (newer than all): chooser at 440 px | **pass**. "Last used" shows exactly three: `rig four` (primary, `3# · 7ft · 305 Sink tip · …`, `Black Gnat #14`), `rig three` (`2# · 6ft · 305 Floating · …`, `Olive Emerger #14`), `rig two` (`Klinkhamer #14`); `rig one`, the never-used and the retired rig are not there; the tree is below. Tapping the second row started the session: `session_rods` has that rig's `angler_rig_id`, its line and `flies_on_cast {point: Olive Emerger 14}` |
| 4a | `markRigUsed`, by that tap in the app | **pass**: `updated_at` `2026-11-01T10:00:00Z` → unchanged; `last_used_at` `2027-01-03T09:00Z` → `2026-12-10T14:58:03Z` |
| 4b | `writeBackLastFlies` | **pass for the update it sends** (a signed-in PATCH of `last_flies`, `last_flies_at` only): `updated_at` unchanged, flies stored. **Not run:** ending a session in the browser so that `ActiveSessionShell` makes the call itself |
| 5 | Rename without `updated_at` moves it forward; an update sending its own `updated_at` keeps it | **pass** (signed-in PATCHes: `2026-11-01…` → `2026-12-10T14:58:05Z`; sent `2026-12-25T12:00:00Z` kept). The SQL check also covers a retire sent together with a use (moves `updated_at`). **Not run:** `renameNode` from the Settings tree screen itself |

Not run: anything on the phone; the published site (Task 1 is not published).

## For Claude

1. **`saveToTree` has the same fault in one branch.** When the wizard's "save" finds a rig that already matches, it updates only `last_used_at` (+ `last_flies`, `last_flies_at`) but also sends `updated_at: now`. That is a use, not an edit, and it would beat an offline phone rename the same way. The prompt says saves keep `updated_at`, so I left it. If you agree, the fix is to drop `updated_at` from that one update (the new trigger then keeps the old value).
2. **No "add a rod mid-session" in the PWA.** If the spec expects one, it needs its own prompt.
3. `admin-purge-test-data` does not remove a test login's `angler_lines` / `angler_rigs`; I deleted mine by hand as the test login.

## Files

- `src/services/rodTree.ts`, `src/services/rodTree.test.ts`
- `src/components/diary/setup/ChooserView.tsx`
- `drizzle/migrations/0048_305_rig_use_is_not_an_edit.sql`, `supabase/tests/305_rig_use_is_not_an_edit.sql`
- `AGENTS.md`, `roadmap.md`
