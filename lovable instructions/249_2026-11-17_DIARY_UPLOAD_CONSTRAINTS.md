# 249 — Diary uploads: fish under 1 lb, stop overwriting what the phone did not send, name the rule a row broke

**Date:** 2026-11-17
**Status:** DRAFT. Not sent, not applied. Nothing here is live until the reply file exists.
**Origin:** Mobile app review, 2026-11-17 (items A1, A2, A3, A8). Read from the
deployed-source mirror at `5c2df98` (2026-09-17), which predates 246. **Apply after 246
and 247.** If `upload-diary-sessions` still calls `requireAdmin` (246 not applied), stop
and say so; do not apply this on top of the pre-246 code.

Confirmed on a phone on 2026-11-17: a session containing a 0.5 lb catch and a rod change
was recorded on 2026-09-20; the server holds the session row with **0 events**. The app
has been fixed to stop sending the rows the server rejects. This prompt fixes the server
side of the same problems, which also affect the web app.

Four tasks. **Do every task.** Change nothing not named here. Reply with the checklist at
the bottom, filled in.

**Do not change, in any task:**
- the auth gate of either upload function (`X-Admin-Secret`, or `requireUser` plus the
  ownership checks from 246). No new unauthenticated path, no relaxed check.
- the request caps from 246 (1–50 sessions, 1–2000 events per call).
- the response shape `{ inserted, failed }` on success. The phone parses it.
- `session_events_rig_position_check` and `session_events_dropper_position_check`. They
  are right; the phone was wrong and has been fixed (see "Context").

No `.catch(() => null)` or empty `catch {}` anywhere in the changed code: every caught
error goes to `console.error`. No new environment variable, URL or default is needed.

---

## Task 1 — migration: a fish under 1 lb must be storable

### Problem

`supabase/migrations/20260607092731_*.sql` added:

```sql
CHECK (weight_lb IS NULL OR (weight_lb > 0 AND weight_lb <= 50))
```

`weight_lb` and `weight_oz` are `INTEGER`. A 10 oz fish is `weight_lb = 0, weight_oz = 10`,
and `weight_lb > 0` rejects it.

- **Web app:** `src/lib/parseSize.ts` → `parseWeight("0.5")` returns `{ lb: 0, oz: 8 }`,
  and `CatchFlow.tsx` / `CatchEditForm.tsx` write that. So the web app cannot save a fish
  under 1 lb either: the insert fails.
- **Phone:** sent the same `weight_lb = 0`. The events upsert is one statement, so that
  one row rejected **every** event in the session, on every retry.

### Pre-flight (run first, report the three numbers)

```sql
SELECT
  count(*) FILTER (WHERE weight_oz IS NOT NULL AND (weight_oz < 0 OR weight_oz > 15)) AS oz_out_of_range,
  count(*) FILTER (WHERE weight_lb = 0 AND COALESCE(weight_oz, 0) = 0)                 AS zero_weight,
  count(*) FILTER (WHERE weight_lb IS NULL AND weight_oz IS NOT NULL)                  AS ounces_only
FROM public.session_events;
```

If `oz_out_of_range` or `zero_weight` is not 0, **stop and report the rows**. Do not widen
the constraint to fit them and do not update them.

### Required change

```sql
BEGIN;

ALTER TABLE public.session_events
  DROP CONSTRAINT IF EXISTS session_events_weight_lb_bounds;

-- Pounds 0..50. Zero pounds is allowed only with ounces (next constraint).
ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_lb_bounds
    CHECK (weight_lb IS NULL OR (weight_lb >= 0 AND weight_lb <= 50));

ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_oz_bounds
    CHECK (weight_oz IS NULL OR (weight_oz >= 0 AND weight_oz <= 15));

-- "0 lb" with no ounces is not a weight.
ALTER TABLE public.session_events
  ADD CONSTRAINT session_events_weight_nonzero
    CHECK (NOT (weight_lb = 0 AND COALESCE(weight_oz, 0) = 0));

COMMIT;

NOTIFY pgrst, 'reload schema';
```

Both of these must be accepted afterwards, because both are in use:

| weight_lb | weight_oz | Written by |
|---|---|---|
| `0` | `8` | web app (`parseWeight`) |
| `NULL` | `8` | phone, from the 2026-11-17 build (the only form the old constraint accepts) |

Leave `session_events_length_inches_bounds` as it is.

---

## Task 2 — `upload-diary-sessions`: write only what was sent

### Problem (mirror, `index.ts` lines 37–43)

```ts
const rows = sessions.map((session: any) => ({
  ...session,
  venue_id: session.venue_id ?? null,
  end_latitude: session.end_latitude ?? null,
  end_longitude: session.end_longitude ?? null,
  gps_altitude: session.gps_altitude ?? null,
}));
```

The upsert is `onConflict: "id"`, so every key in the row is written on update. The
phone never sends `venue_id` or `gps_altitude`, so **every phone push sets them to
NULL**, including the re-push after the angler edits a catch. It also sent
`created_at: <now>` on every push, moving the creation time forward each time.

### Required change

1. Remove the four `?? null` fills. A key the client did not send must not be in the row.
2. **User path only** (`via: "user"`): delete `created_at` from every row before the
   upsert. The column has `DEFAULT now()`; a client must not set or move it. The secret
   path is unchanged (master sets it for historic rows).
3. A bulk upsert writes NULL for a key that one row lacks and another has. So if the rows
   in a request do not all have the same set of keys, upsert them in groups that do:

   ```ts
   function groupBySameKeys<T extends Record<string, unknown>>(rows: T[]): T[][] {
     const groups = new Map<string, T[]>();
     for (const row of rows) {
       const sig = Object.keys(row).sort().join(",");
       const g = groups.get(sig);
       if (g) g.push(row); else groups.set(sig, [row]);
     }
     return [...groups.values()];
   }
   ```

   Upsert each group with the existing call. If any group fails, return the error
   response and stop. The cap from 246 already bounds the number of rows, so the number
   of groups is bounded by it.
4. Everything else stays: the gate, forcing `user_id` on the user path, the 403 for a
   session that is not the caller's, `{ inserted, failed }`.

---

## Task 3 — `upload-diary-events`: write only what was sent, and say which rule a row broke

### Problem (mirror, `index.ts` lines 36–54)

The same pattern, with twelve fills: `gps_accuracy`, `gps_altitude`,
`sensor_pressure_hpa`, `sensor_light_lux`, `sensor_compass_deg`, `event_wind_gusts`,
`event_rain_mm`, `event_cloud_pct`, `event_pressure_trend`, `weight_display`,
`measurement_mode`, `length_inches`. The phone sends four of them; the other eight are
overwritten with NULL on every push.

Second problem: when one row breaks a CHECK, the whole call fails, and after 246 the
phone is told only `{"error":"upload failed"}`. The phone now finds the bad row by
halving the batch and shows the angler which event it was, but it cannot say **why**.

### Required change

1. Remove all twelve `?? null` fills.
2. **User path only:** delete `created_at` from every row before the upsert.
3. Use the same `groupBySameKeys` grouping as Task 2 (put the helper in `_shared/` and
   import it in both functions).
4. When the upsert fails with a Postgres integrity error (`error.code` starts with
   `"23"`: check, not-null, foreign-key, unique):
   - respond **422**, not 500;
   - body: `{ "error": "row rejected: <constraint>", "code": "<error.code>", "inserted": 0, "failed": <rows in the request> }`
   - `<constraint>` is the constraint name taken from `error.message` with
     `/constraint "([^"]+)"/`; if there is no match, use `error.code`.
   - **Never** return `error.details` or the whole `error.message`: `details` contains the
     failing row's values. The constraint name is schema, not user data, and this is the
     only relaxation of 246's "generic error" rule. Keep the full error in `console.error`.
5. Any other failure stays as 246 left it: 500 `{"error":"upload failed"}`.
6. Everything else stays: the gate, the ownership and re-parenting checks, the 1–2000 cap,
   `{ inserted, failed }` on success.

Apply point 4 to `upload-diary-sessions` as well (same code, same body).

---

## Task 4 — web app: read and show what the phone now sends

Display and form changes only. No new queries, no new tables.

1. **`src/components/diary/CatchEditForm.tsx`** (the `weightLb` initial state, about
   line 87). It reads the weight only when `weight_lb != null`, so a phone catch stored as
   `weight_lb NULL, weight_oz 8` opens with an **empty** weight, and saving the form then
   clears the weight. Initialise from either column:

   ```ts
   const hasWeight = initial?.weight_lb != null || (initial as any)?.weight_oz != null;
   // ...
   hasWeight
     ? String((initial?.weight_lb ?? 0) + (((initial as any)?.weight_oz ?? 0) / 16))
     : ""
   ```

   The `measureMode` initialiser just above it must not treat that row as a length:
   leave it keyed on `measurement_mode === "length"` first, as it is.

2. **`src/pages/DiaryEntry.tsx`** (about lines 650 and 711). The position shown is
   `event.rig_position`. A catch on an interior dropper of a 4–6 fly cast has
   `rig_position NULL` and `dropper_position 'd1'..'d4'`, so it shows no position. Show
   `rig_position` when set, otherwise `dropper_position` as "dropper 1" … "dropper 4".
   Add `dropper_position` to the event type/select if it is not already loaded.

Do not change `parseSize.ts`: with Task 1 applied, `{ lb: 0, oz: 8 }` is valid.

---

## Reply checklist (fill in every line)

- [ ] 246 confirmed applied before starting (gate is secret-or-`requireUser`, not `requireAdmin`)
- [ ] T1 pre-flight numbers: `oz_out_of_range = `, `zero_weight = `, `ounces_only = `
- [ ] T1 migration filename; the three constraints as `pg_get_constraintdef` prints them
- [ ] T2 `upload-diary-sessions`: four fills removed; `created_at` dropped on the user path only; grouped upsert; gate, ownership checks and cap unchanged
- [ ] T3 `upload-diary-events`: twelve fills removed; `created_at` dropped on the user path only; grouped upsert; 422 `row rejected: <constraint>` for `23xxx` in both functions, with no `details` and no full message; gate, ownership checks and cap unchanged
- [ ] T4 `CatchEditForm.tsx` reads ounces-only weights; `DiaryEntry.tsx` falls back to `dropper_position`
- [ ] Every file changed, listed
- [ ] Response log written to `lovable instructions/responses/249_response.md` (protocol 128)

---

## Verification (master side, after the reply; not for Lovable)

The reply is not proof. Pull `ink-weaver-hub`, then:

**Source (grep one marker per task)**
- `upload-diary-sessions/index.ts` and `upload-diary-events/index.ts`: no `?? null` left
  in the row mapping; `groupBySameKeys` imported; `row rejected` present; `created_at`
  deleted inside the user-path branch only.
- The gate is still the first thing each handler does after `OPTIONS`, and the 246
  ownership checks are still there. `grep -n "requireUser\|x-admin-secret\|not your session"`.
- `grep -rn "catch(() => null)\|catch {}" supabase/functions/upload-diary-*` → nothing.
- Search the rest of `supabase/functions/` for the same null-fill pattern
  (`?? null` inside a `.map(` that feeds an upsert). It usually exists in more than one
  place; list what is found, fix nothing without a prompt.

**Auth unchanged (both functions)**
- No credentials → **401**. Wrong `X-Admin-Secret` → **401**. Anon key as bearer → **401**.
- Signed-in user, another user's session id → **403**.

**Database**
- `SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.session_events'::regclass AND conname LIKE 'session_events_weight%';`
  → the three constraints from Task 1.

**Behaviour (as a signed-in test user, on a throwaway session; delete it afterwards with `delete-diary-events` + master)**
1. Events with `weight_lb: null, weight_oz: 8` and with `weight_lb: 0, weight_oz: 8` → **200**, both stored.
2. Event with `weight_lb: 0, weight_oz: 0` → **422**, body names `session_events_weight_nonzero`, and contains no row values.
3. Event with `rig_position: "d1"` → **422**, body names `session_events_rig_position_check`.
4. Push a session, read `created_at`; push it again with a later `created_at` in the body → `created_at` unchanged.
5. Set `venue_id` on the test session (master), push the session again without a `venue_id` key → `venue_id` still set. Same for an event's `gps_altitude`.
6. `{ inserted, failed }` unchanged on success.

**Phone (needs the 2026-11-17 build installed)**
- The sessions shown as "waiting to sync" upload on the next launch with no action.
  `sync.failed` in the phone log (`tools\pull_logs.bat`) names any that do not, with the
  status and body.
- The 2026-09-20 session has its events on the server (it had 0).

**Web app:** the two UI changes in Task 4 cannot be verified from here. Check by eye: open
a phone catch under 1 lb in the edit form (weight shows 0.5, saving keeps it), and a catch
on a dropper of a 5-fly cast (shows "dropper 2").

## Context

- App side: `FishingDiary/src/network/sessionMapper.ts` (`splitWeight`, `splitPosition`),
  `FishingDiary/src/network/syncSession.ts` (row isolation, `sync.failed`). Tests:
  `FishingDiary/__tests__/sync_mapper.test.ts`, `sync_session_isolation.test.ts`.
- From the 2026-11-17 build the phone no longer sends `created_at`, `notes` or
  `angler_location` on sessions, `is_best_fish` on events, or a made-up
  `fishing_type: 'Bank'` (it sends NULL); and it sends `d1`–`d4` in `dropper_position`,
  never in `rig_position`. Tasks 2 and 3 protect the same columns against an older build
  and against master's own multi-row pushes.
- Not in this prompt, because nothing in the mirror shows a server change is needed:
  `fishing_type` (the column is nullable and the CHECK passes NULL),
  `compute-session-summary` (already idempotent: upsert on `session_id`),
  `delete-diary-events`, `upload-diary-trail` (its 5,000-point limit stays; the phone now
  thins a longer trail before sending).
