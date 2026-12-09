# 293 — response (applied 2026-12-09)

**Status:** applied. The prompt is marked HELD until the privacy policy is published in the app.
There is no privacy policy in the app. I asked; the owner answered "Build 293 now" and "ignore the
privacy policy issue, i am the only user atm" (2026-12-09 12:54 UTC). Database and functions are
live; the screens are in the preview and need **publish (Update)**.

## Task 1 — `admin_access_log` (`0042_admin_access_log.sql`)
The prompt's table, plus: all privileges revoked from PUBLIC, anon, authenticated; the service role
is granted **only SELECT and INSERT** (so no function can update or delete a row); an index on
`(angler_id, at desc)`. RLS on, no policies. Added to `ALLOWED_TABLES` in `admin-dump-diary`.

## Task 2 — `admin-view-diary`
Order: `X-Admin-Secret` present → 403; no bearer → 401; not in `app_admins` → 403; token `aal` not
`aal2` → 403 `{"error":"two-step sign-in required"}`; body (strict, `body.ts`, tested) → 400;
then the read; then the log row; then the data. Log insert fails → 500, no data.
- `list_anglers`: id, display_name, session_count, last_session_date, is_test_login. No emails.
- `list_sessions`: id, venue_name, venue_id, venue_type, session_date, start_time, end_time,
  is_active, catch_count (sum of `quantity`, 1 when null), plus `angler {id, display_name}`.
- `open_session`: `session` (all columns, incl. `weather_log`), `events`, `rods`, `trail`
  (paged, 1,000 × 20), `weather` (`session_weather_log`), `summary`, `angler`. Wrong angler → 404
  before any log row.
- `limit` capped at 500. Service role reads only; no write to any diary table, no recompute call,
  no `share_links`.

## Task 3 — two-step sign-in
- Settings → "Two-step sign-in" (rendered only when `is_admin()` is true): set up an authenticator
  app (QR + key, confirm with a code), turn off.
- `TwoStepGate` in `ProtectedRoute`: an account that has a verified factor is asked for the code
  before any signed-in page. If the level cannot be read the app still opens (the server check on
  `admin-view-diary` is the real gate). Non-admins are never offered enrolment.

## Task 4 — screens
`/admin/anglers`, `/admin/anglers/:anglerId`, `/admin/anglers/:anglerId/sessions/:sessionId`; links
from Settings (admins) and the admin upload page. Banner on every page. The session page shows
times, fish, fish per hour, notes, timeline, the diary's trail map (`SessionTrailMap readOnly`: no
Move / Place / Add), rods and weather. It is a new read-only page, not `DiaryEntry` (which
recomputes and edits); nothing on these pages calls a write or recompute function. Without two-step
the page shows the code prompt instead of loading.

## Verify
1. No auth → 401; `X-Admin-Secret` → 403; Lovable test login (signed in, not admin) → 403 "Not an
   admin"; the owner without two-step → the page shows the two-step prompt and lists nothing
   (browser, owner session, read-only). PASS (`fishtest_ci` not run: no password here)
2. Unknown key / bad ids → refused by `parseViewBody` (unit tests). The live 400 and the 404 need an
   admin token with two-step: **not run** — owner.
3. **Not run** — needs the owner's authenticator. Note: the Lovable login has no sessions (purged
   after 294), so open one of your own or a `fishtest_ci` one.
4. To be compared around step 3. Now: `admin_access_log` 0 rows; 40 sessions; `angler_venue_stats`
   md5 unchanged (`c74ab95d…`).
5. Lovable login: `admin_access_log` → 403 permission denied; the owner's sessions by REST → `[]`.
   Diary policies untouched. PASS
6. `admin-dump-diary?table=admin_access_log` → 200, `rows: []` (no look has happened yet). PASS
7. Scan: 8 findings, all info. PASS
Tests: 5 new (body, limit cap, `aal`); 153/153. Browser: test login sees no two-step section and
"This page is for admins only."

## For Claude
1. Enrolment, the sign-in code screen and steps 2–4 are untested end to end: they need a real
   authenticator on the owner's account.
2. If the owner loses the authenticator he cannot get past the code screen; the factor then has to
   be removed for him from the backend. There are no recovery codes.
3. The admin's own diary viewed through `/admin/anglers` is logged like anyone's.
4. `admin_email` is stored lower-case.

## Rollback
As in the prompt; also remove `TwoStepGate` from `ProtectedRoute`.
