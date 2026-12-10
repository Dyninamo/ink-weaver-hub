# 306 — Batch: advice sharing works again, no invented forecasts, a save is a use, test clean-up, security findings

**Date:** 2026-12-10
**Status:** drafted, **not sent**. Waiting for the January Lovable credit refill; it may also carry
the launch prompts (entitlements, delete-my-account) if those are ready.
**Origin:** follow-ups Lovable reported in 304 and 305 ("For Claude"), each re-read in the hub source at
`39ddb17`, plus Claude's security review of 2026-12-10. Batched into one prompt because Lovable credits are
short.
**Not in this prompt:** an admin screen to confirm `pending_review` venue email suggestions (email is broken
until the Resend key is fixed, so nothing can be sent anyway; next month); add-a-rod-mid-session on the PWA
(needs a spec decision first); the domain move.

**Credits are short: one pass.** Do not test on the live site with a test login, and do not run clean-ups:
Claude checks the live site afterwards. Unit tests only.

## Task 1 — Advice sharing from the Dashboard works again

`Dashboard` → "Share selected" opens `ShareDialog`, which calls `createShareLinks(queryIds)` in
`src/services/shareService.ts`. That posts `{ queryIds }` to `create-share-link`, which since its rewrite
only accepts `type: 'session'` / `'group_invite'`, so every advice share fails today. `shareViaSMS` calls
`share-via-sms`, which does not exist.

- `createShareLinks(queryIds)`: insert one `shared_reports` row per query **from the client** as the signed-in
  user (`query_id`, `created_by = auth.uid()`, `share_token` = 32 random URL-safe characters from
  `crypto.getRandomValues`), then return the tokens. The 304 INSERT policy already refuses a query that is not
  the caller's, so no edge function is needed. On a unique-token clash, retry once with a new token.
- Remove the SMS option from `ShareDialog` and delete `shareViaSMS` (no function behind it, no SMS provider).
- `get-shared-report` and `share-via-email` are unchanged.

## Task 2 — `get-weather-forecast`: no invented weather

For dates more than 5 days ahead it returns random numbers (`Math.random()` temperature, wind, direction,
conditions, rain, humidity, pressure) as if they were a forecast.

- Beyond the forecast range, answer `{ available: false, reason: "beyond_forecast_range", available_from:
  "<date 5 days before the requested date>" }` with status 200, and no weather fields.
- Every caller (`src/services/weatherService.ts` and whatever renders it) shows "Forecast available from
  <date>" instead of numbers. Find any other place that treats the old random values as data and list it in
  the response.

## Task 3 — Saving a matching rig is a use, not an edit (305 follow-up)

`saveToTree` in `src/services/rodTree.ts`, branch "matching rig exists" (the
`.update({ last_used_at: now, updated_at: now, ...fliesPatch })` call): drop `updated_at`. The 305 trigger
then keeps the old value, as it does for `markRigUsed`. Unit test: that update no longer sends `updated_at`.

## Task 4 — `admin-purge-test-data` clears everything a test login makes

It skips `venue_outreach`, `angler_lines` and `angler_rigs`, so test logins leave rows behind (Lovable
deleted 305's by hand). `session_rods` already goes with its session (ON DELETE CASCADE). Add, scoped exactly like the existing deletes (the agent's test users only,
`users` from `test_fixtures`):

- `angler_rigs` then `angler_lines` where `user_id` in `users`;
- `venue_outreach` where `user_id` in `users`.

Keep `ai_usage_daily` as it is (the function's header keeps it on purpose).

Return the count per table, as it does today. No change to auth (it is `requireAdmin`).

## Tasks S1–S14 — security (Claude's review, 2026-12-10)

From a read-only review of the hub at `39ddb17`: 9 Opus reviewers, 2 skeptics per finding, then an
independent second opinion from a different model on every survivor. Only findings an anonymous visitor or
an ordinary signed-in angler can reach are here, plus two cheap admin-side ones (S11, S12). Thirteen
low-severity findings are deferred to February (listed at the end). Line numbers are from `39ddb17`.

### S1, S2 — moved to prompt 307 (sent 2026-12-10)
The shared-map XSS and `query_cache` went ahead on their own. If 307 is live when this is sent, skip them.

### S3 — `public_profiles` lists every user to anonymous visitors (medium)
`REVOKE ALL ON public.public_profiles FROM anon;` (signed-in reads stay). In `handle_new_user()`, drop the
`split_part(NEW.email,'@',1)` fallback for `display_name` (use `''`; `DisplayNameGate` then asks for a name).
Keep `SECURITY DEFINER`, the `search_path` and the existing revokes. Existing rows are not changed.

### S4 — `share_links` and `get_share_link` (medium)
- Drop the `share_links_auth_insert` policy and `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.share_links FROM PUBLIC, anon, authenticated;` `create-share-link` (service role) stays the only
  writer, so users cannot store forged cards.
- Remove `avatar_colour`, `inviter_avatar_colour`, `initials`, `inviter_initials` from existing
  `card_snapshot`s (`card_snapshot - 'avatar_colour' - …`).
- `get_share_link` returns the whole row to anon, including the private session id and the sharer's
  profile id. Re-create it to return only `link_id, type, card_snapshot, expires_at` (revoke from PUBLIC,
  grant to anon and authenticated). Check every caller of it in `src/` still gets what it renders.

### S5 — `angler_venue_stats` writable by users (medium)
Same pattern as 304 did for `session_summaries`. Drop the INSERT, UPDATE and DELETE policies for users and
`REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.angler_venue_stats FROM PUBLIC, anon, authenticated;`
Keep SELECT. Then repair: delete rows with no `session_summaries` row for the same user and venue, set
`general_ability = NULL` on the rest, run `recompute_angler_venue_stats` for each remaining pair and
`recompute_venue_stats` for each venue. Report row counts before and after. The migration fails if anon or
authenticated still hold INSERT, UPDATE or DELETE.

### S6 — `get-river-conditions` writes the shared venue→gauge map for any name (medium)
Keep the request contract (the phone calls it). Return 400 for `venue_name` over 120 characters. Persist a
mapping only when `venues_new` has a **listed** venue of that exact name (`isListed`), the request's
`lat/lon` are within 2 km of it, and no `river_hint` was sent. On read, ignore `*_auto` rows whose gauge is
over `MAX_DISTANCE_KM` from the request position. Data migration (named so you can approve it):
`DELETE FROM public.venue_station_map WHERE match_type IN ('nearest_auto','same_river_auto');` (a cache;
rediscovered on the next request).

### S7 — `share-via-email` must not be an open relay when email is repaired (medium)
- `recipientEmail`: a string ≤ 254 characters matching a plain address pattern; trim and lower-case it.
- After the existing insert-then-count, two more caps on `outbound_email_log`: at most 3 per recipient per
  24 h (all senders), and a global daily cap `SHARE_EMAIL_GLOBAL_DAILY` (env, default 100); over either,
  release the row and answer 429. Index: `outbound_email_log (function_name, recipient, sent_at desc)`.
- Refuse (403) unless the sender's email is confirmed.
- No user-written text in the email: drop `customMessage` and the `advice_text` excerpt (the button leads
  to the report); remove the message box from the email part of `ShareDialog`.

### S8 — Paid AI calls: validate inputs before quota (medium)
One shared helper, `_shared/ai_input.ts` (`isIsoDate`, `capString`, `pickNumbers`), used by all three, with
every check **before** the quota is taken:
- `get-ai-advice-v2`: `venue_name` 1–120 characters, `target_date` `YYYY-MM-DD` and a real date;
  `forecast_override` only for admins, otherwise ignored.
- `get-fishing-advice`: same for `venue`/`date`; ignore `weatherData` from the body (the PWA never sends it).
- `ask-ghillie`: `venue_id` ≤ 64 characters; `surface` one of the allowed values; use the stored venue name
  when `venue_id` resolves, else the client's name cut to 120; rebuild `weather_snapshot` from known numeric
  keys only (both spellings the PWA sends); refuse a prompt over 1,500 characters.
- `_shared/anthropic.ts`: throw before the fetch if system prompt plus messages exceed 60,000 characters.

### S9 — No database or exception text returned to users (low, one rule across files)
Log the detail, return a fixed body. `upload-diary-trail`, `delete-diary-events` (also: UUID checks on
`session_id` and `event_ids`, at most 500 ids), the outer catch of `get-ai-advice-v2`, `get-fishing-advice`,
`get-basic-advice`, `get-venue-advice`, `get-river-conditions`, `poll-session-weather`, `on-session-logged`,
`submit-notable-fish`, `witness-notable-fish`, `get-shared-report` (`{ "error": "Internal error" }`, 500), and
`compute-session-summary` (detail only for admins). Wrap `req.json()` so a bad body is a 400.
**Do not change** the 404 `{"error":"Session not found"}` or 403 `{"error":"Forbidden"}` bodies: the phone
matches the 404 text. Leave admin-only functions as they are (master scripts read their errors).

### S10 — `venue_requests` caps can be skipped (low)
In `venue_requests_enforce_caps()`, for `source IN ('phone','pwa')`: set `NEW.created_at := now()` (the
INSERT policy lets a client backdate it past the 24-hour count), then take
`pg_advisory_xact_lock(hashtext('venue_requests_caps'), hashtext(NEW.user_id::text))` before the counts.
Body otherwise unchanged; the existing cap tests must still pass.

### S11 — `publish-table` writes only master's tables (low, admin-side)
`sync_register` refuses only three names, so the admin secret can rewrite `app_admins` or delete
`admin_access_log` rows as the definer. Create `public.sync_allowed_tables (table_name text primary key)`
(RLS on, no policies; SELECT for `service_role` only), seeded by migration from the **attached list** (65
names). `sync_register`, `sync_begin` and `sync_finish` raise `'% is not a publishable table'` for any other
table. The migration asserts `sync_register` raises for `app_admins`, `admin_access_log`, `test_fixtures`,
`fishing_sessions`, `user_profiles` and succeeds for `sync_probe`.

### S12 — `admin-dump-diary` for the secret only (low, admin-side)
After the `requireAdmin` check: `if (auth.via !== "secret")` return 403 (a signed-in admin reads diaries
through `admin-view-diary`, which is logged and needs two-step sign-in). Fix the header comment.

### S13 — `get-venue-advice` data-only path (medium)
Validate `date` (`YYYY-MM-DD`, yesterday to today + 16 days); resolve the venue first and key the cache on
`venue_id` + date, never on raw client text (match the name with `.eq` on the normalised name, not a
pattern); count uncached builds per user with `consume_ai_quota(user, 'get-venue-advice-build', 200)`
before the fetches (429 over the cap); delete expired `query_cache` rows on write.

### S14 — Deferred to February (do not do now)
Low severity, listed so they are not lost: diary tombstone takeover by id; find-venue-email DNS-based SSRF
and session_id check; get-river-conditions rate limit; shared-cache timing; venue_stats exposure of opted-out
anglers; notable_fish client policies; send-venue-report free text; submit-notable-fish bucket reads;
project-wide AI ceiling; social-layer card/reply/affiliation policies; record_reference_value; on-session-logged
affiliations.

**Files attached:** `lovable instructions/306_sync_allowed_tables.txt` (S11's 65 table names).

## Verification (unit tests only; Claude probes live)

1. `shareService` test: `createShareLinks` inserts one row per query with a 32-character token and returns
   the tokens; no call to `create-share-link`.
2. `get-weather-forecast` unit test: a date 10 days ahead returns `available: false` and no weather fields;
   no `Math.random` left in the function.
3. `rodTree.test.ts`: the matching-rig save does not send `updated_at`.
4. `_shared/ai_input.ts` tests; a bad `target_date` / oversized prompt is refused before the quota is taken.
5. The S5 and S11 migrations' own assertions pass.
6. Whole suite and build pass.

## Response

Write `lovable instructions/responses/306_response.md`, kept short: files changed, any migration SQL, the
other places that used the old random forecast (Task 2), test results, and anything done differently from
this prompt.
