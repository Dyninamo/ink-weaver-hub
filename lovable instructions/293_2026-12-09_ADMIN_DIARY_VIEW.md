# 293 — the owner can read any angler's diary, read-only, and every look is logged

**Date:** 2026-12-09
**Status:** drafted, **HELD**: do not send until the owner has approved the privacy policy
(`docs/PRIVACY_POLICY_DRAFT_2026-12.md`) and it is published in the app. The policy is what tells
anglers the operator can see their diary; this prompt must not go live before it.
**Needs 292 live first** (`app_admins`, `is_admin()`).
**Origin:** owner, 2026-12-09: "I am God, I should see everything." Today the master copy already
holds every diary (nightly `admin-dump-diary` pull); this gives the owner the same view in the app.

## Design (why not RLS)

Do **not** widen the owner-only read policies on the diary tables. Adding `OR is_admin()` to them
would let the admin read every diary through every screen and every REST call, with nothing
recording it. Instead: one admin-only edge function reads with the service role, writes a log row
for every read, and returns the data. The diary tables' policies stay exactly as they are.

## Task 1 — the access log

```sql
CREATE TABLE public.admin_access_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  admin_email text NOT NULL,
  angler_id   uuid NOT NULL,
  session_id  uuid,              -- NULL when the admin opened the angler's session list
  action      text NOT NULL CHECK (action IN ('list_anglers', 'list_sessions', 'open_session'))
);
ALTER TABLE public.admin_access_log ENABLE ROW LEVEL SECURITY;
```

No policies and no grants to `anon` or `authenticated`: only the service role reads or writes it.
Rows are never updated or deleted by any function. (`list_anglers` rows carry the admin's own id as
`angler_id`.) Add `admin_access_log` to `ALLOWED_TABLES` in `admin-dump-diary` so master can read it.

## Task 2 — `admin-view-diary`

New edge function. Auth before any logic:

- **JWT only** through `_shared/admin_auth.ts`'s user path (the `X-Admin-Secret` path is refused here
  with 403: master already has the data and a shared secret is not a person);
- **two-step sign-in required:** the JWT's `aal` claim must be `aal2`, else 403
  `{"error":"two-step sign-in required"}`.

Body, strictly validated (any other key → 400):

| `action` | Also needs | Returns |
|---|---|---|
| `list_anglers` | — | every user with at least one diary session: id, display name, session count, last session date, whether they are a test login. No emails |
| `list_sessions` | `angler_id` | that angler's sessions: id, venue, start/end, catch count |
| `open_session` | `angler_id`, `session_id` (must belong to that angler, else 404) | the session with its events, rods, trail, weather and summary, in the shape the diary screens already use |

Each successful call inserts one `admin_access_log` row **before** returning; if the insert fails,
return 500 and no data. Bound `list_*` with `Math.min(limit, 500)`.

The function never writes to any diary table, never triggers `compute-session-summary`,
`compute-angler-stats` or any other recalculation, and never touches `share_links`.

## Task 3 — two-step sign-in for admins

In Settings, for an admin only (`is_admin()` from 292): a "Two-step sign-in" section to enrol an
authenticator app (Supabase Auth MFA, TOTP), and the challenge screen at sign-in when a factor is
enrolled. Non-admins see nothing new.

## Task 4 — the screens

`/admin/anglers` (admin nav): the angler list → an angler's sessions → a session, reusing the diary's
session and trail-map components fed from `admin-view-diary`, with:

- a banner on every page: **"Read-only: you are viewing <display name>'s diary. This view is logged."**
- no edit, move, delete, share or end controls, and no calls to any write or recompute function from
  these pages (check the reused components for side effects on mount, e.g. summary recompute or
  trail upload, and switch them off for this view);
- if the admin has not passed two-step sign-in, the page asks for it instead of loading.

## Verify

1. `admin-view-diary` with no auth → 401; with `X-Admin-Secret` → 403; as `fishtest_ci` (signed in,
   not admin) → 403; as the owner without two-step → 403 "two-step sign-in required".
2. Body with an unknown key → 400; `open_session` with a session of a different angler → 404 and no
   log row.
3. As the owner with two-step (owner runs this; you may not have the factor): `list_anglers`,
   `list_sessions` for the Lovable login, `open_session` on one of its sessions → three
   `admin_access_log` rows with the right actions and ids.
4. md5 of `fishing_sessions`, `session_events`, `session_summaries`, `angler_venue_stats` before and
   after step 3: identical (viewing changes nothing).
5. As `fishtest_ci`: `select` on `admin_access_log` → permission denied; its own diary still reads
   as before; another user's diary still returns nothing (the owner-only policies are unchanged).
6. `admin-dump-diary` `table=admin_access_log` returns the rows from step 3.
7. Security scan: no new finding above "info".

## Rollback

Drop `admin-view-diary`, the `/admin/anglers` pages and the Settings MFA section (enrolled factors can
stay); remove `admin_access_log` from `admin-dump-diary`. Keep the `admin_access_log` table and its
rows (it is the record the privacy policy promises).

## Master side (not for Lovable)

After this is live, Claude Code adds `admin_access_log` to the nightly diary pull (not built yet), so the record survives on master; an angler's
request for "who looked at my diary" is answered from it.
