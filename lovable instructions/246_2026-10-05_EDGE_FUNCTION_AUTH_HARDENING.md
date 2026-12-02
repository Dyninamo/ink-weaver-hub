# 246 — Edge-function auth hardening: diary sync for every user, email abuse, two open functions

**Date:** 2026-10-05
**Origin:** Full project review (`docs/PROJECT_REVIEW_2026-10.pdf`, items C3, S1, S2,
S4, S5). Each was read from the deployed-source mirror at `5c2df98` (2026-09-17)
and has to be re-verified against the live functions after this prompt lands.

Five tasks, all in `supabase/functions/`. **Do every task.** Do not change any function
not named here. Reply with the per-task checklist at the bottom, filled in.

---

## Task 1 — `upload-diary-sessions` and `upload-diary-events`: let every user sync their own diary

### Problem

Both functions call `requireAdmin`. The React Native diary app sends the signed-in
user's own JWT, and `ADMIN_EMAILS` holds one address, so **every user except the admin
gets a 403**. Their sessions never reach Supabase.

Both functions also spread the whole request body into a **service-role** upsert keyed on
`id` (`...session`, `...event`). So a bare swap to `requireUser` would let any user
overwrite any other user's sessions, or set any `user_id`. **Do not just swap the gate.**

### Required change: copy the `delete-diary-events` gate, then add ownership checks

Use the same two-path `gate()` as `supabase/functions/delete-diary-events/index.ts`:
- `X-Admin-Secret` → `via: "secret"`. **Leave behaviour unchanged for this path.** The
  master-side `Database/resync_sessions.py` uses it to push historic and passport rows
  on behalf of users.
- Otherwise `requireUser(req, corsHeaders)` → `via: "user"`, `userId`.

On the **user path only**, apply these checks in order:

**`upload-diary-sessions`:**
1. `sessions` must be an array of 1–50 items, otherwise 400.
2. Every item must have a string `id`, otherwise 400.
3. Force `user_id = userId` on every row, overwriting whatever the client sent.
4. Look up existing rows: `select id, user_id from fishing_sessions where id in (...)`.
   If any existing row has `user_id` **not equal to `userId` (including NULL)**, reject the
   whole request with 403 `{"error":"not your session"}` and write nothing.
5. Upsert as today.

**`upload-diary-events`:**
1. `events` must be an array of 1–2000 items, otherwise 400. (The largest real session
   has 255 events.)
2. Every item must have string `id` and `session_id`, otherwise 400.
3. Collect the distinct `session_id`s. Each must exist in `fishing_sessions` with
   `user_id = userId`, otherwise 403 `{"error":"not your session"}`.
4. Look up existing `session_events` rows by `id`. If any existing row's `session_id` is
   not in the caller's owned set, return 403. This stops an event being re-parented away
   from another user's session.
5. Upsert as today.

Both functions: on a 500, return `{"error":"upload failed"}`. Keep the detail in
`console.error` only, and do not return `error.message` or `String(err)`.

The response shape `{ inserted, failed }` must stay exactly as it is, because the RN app
parses it.

---

## Task 2 — `send-venue-report`: owner-only, and no overwriting venue contact emails

### Problem

- The session is loaded by `session_id` with the service role and **no ownership check**,
  so any signed-in user can email any other user's session summary.
- `email_override` accepts any address **and writes it into `venues_new.contact_email`**.
  Any user can permanently redirect a venue's outreach address.
- The 90-day cooldown is per venue, not per user.

### Required change

1. After authenticating, load the session with `.select("venue_name, session_date,
   duration_minutes, user_id")`. If `session.user_id !== user.id`, return 403
   `{"error":"not your session"}`. Do this **before** any write or email.
2. `email_override`:
   - Only write it to `venues_new` **if `contact_email` is currently NULL**. Never
     overwrite an existing address.
   - If the venue already has a `contact_email` that differs from the override, send to
     the **existing** address and ignore the override.
3. Per-user rate limit: before sending, count this user's rows in `venue_outreach` with
   `status = 'sent'` and `sent_at` in the last 24 hours. If the count is 5 or more, return
   429 `{"error":"daily limit reached"}`. (The insert at the end already records
   `user_id: user.id`.)

---

## Task 3 — `share-via-email`: cap, ownership, quota, escaping

### Problem

- `shareTokens` has no length cap.
- Tokens are not checked against the caller.
- There is no per-user send limit.
- The recipient can be anyone.
- `customMessage` is interpolated **unescaped** into the email HTML, so anyone can
  inject links into mail sent from `hello@itscatching.uk`.
- Resend's raw error text is returned to the client (`details: errorText`), and so is the
  exception message in the catch block.

### Required change

1. `shareTokens` must be 1–10 items, otherwise 400.
2. Ownership: only include a token whose `shared_reports` row belongs to the caller.
   Select `queries(user_id, ...)` in the existing join and skip any token where
   `queries.user_id !== user.id`. If none remain, return 404 as today.
3. `customMessage`:
   - Truncate to 500 characters.
   - HTML-escape `& < > " '` before interpolating.
   - Add a small `escapeHtml()` helper in the file.
4. Per-user daily quota. Create a migration:

   ```sql
   create table if not exists public.outbound_email_log (
     id bigint generated always as identity primary key,
     user_id uuid not null,
     function_name text not null,
     recipient text not null,
     sent_at timestamptz not null default now()
   );
   create index if not exists outbound_email_log_user_sent
     on public.outbound_email_log (user_id, sent_at desc);
   alter table public.outbound_email_log enable row level security;
   -- no policies: service role only
   ```

   Before sending, count this user's rows for `function_name = 'share-via-email'` in the
   last 24 hours. If the count is 20 or more, return 429 `{"error":"daily limit reached"}`.
   After a successful send, insert one row.
5. Errors: return `{"error":"Failed to send email"}` and `{"error":"Internal server
   error"}` **without** the `details` field. Keep the details in `console.error`.

---

## Task 4 — delete `get-fishing-advice-mock`

It has no auth, `verify_jwt = false`, and inserts into `queries` with the **service
role** using a caller-supplied `userId`. Nothing calls it: there are no references in
`src/` or in the master repo.

- Delete `supabase/functions/get-fishing-advice-mock/`.
- Remove its `[functions.get-fishing-advice-mock]` block from `supabase/config.toml`.
- **Undeploy it** so the live endpoint returns 404. Deleting the folder alone may leave
  the deployed function running.

---

## Task 5 — `batch-recompute`: add `requireAdmin`

There is no auth gate. It creates a service-role client straight away, and the public
anon key is a valid JWT, so anyone can trigger recomputes of up to 200 sessions per call.
Its only caller is `src/pages/AdminRecompute.tsx`, which runs as the admin user.

Add the standard gate as the first thing after the OPTIONS check:

```ts
import { requireAdmin } from "../_shared/admin_auth.ts";
...
const auth = await requireAdmin(req);
if (!auth.ok) {
  return new Response(JSON.stringify({ error: auth.error }), {
    status: auth.status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
```

---

## Reply checklist (fill in every line)

- [ ] T1 `upload-diary-sessions`: gate copied from `delete-diary-events`; user path forces `user_id`, 403 on foreign or NULL-owner rows, 1–50 cap; generic 500
- [ ] T1 `upload-diary-events`: user path checks session ownership and re-parenting, 1–2000 cap; generic 500
- [ ] T2 `send-venue-report`: owner check before any write; override only fills a NULL `contact_email`; 5 per day per-user limit
- [ ] T3 `share-via-email`: 1–10 cap, ownership filter, `escapeHtml(customMessage)` truncated to 500, `outbound_email_log` migration + 20 per day quota, no `details` in responses
- [ ] T4 `get-fishing-advice-mock` folder + config block removed **and undeployed**
- [ ] T5 `batch-recompute` gated by `requireAdmin`
- [ ] List every file changed and the migration filename

---

## Verification (master side, after the reply; not for Lovable)

Pull `ink-weaver-hub`, grep one marker per task in the deployed source, then
runtime-probe:
- RN sync as a **non-admin** user → 200. The same payload with another user's session id → 403.
- `batch-recompute` with no credentials, and with the anon key → both 401.
- `get-fishing-advice-mock` → 404.
- `share-via-email` with 11 tokens → 400, and with a token you don't own → 404.
- `send-venue-report` for another user's session → 403.

Afterwards, search all of `supabase/functions/` for other service-role upserts that spread
a request body (`...session`, `...row`, `...body`). This anti-pattern usually exists in
more than one place.
