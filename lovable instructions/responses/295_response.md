# 295 — response (applied 2026-12-09)

**Status:** database change applied (migration `0043_venue_requests_intake_and_close_venues_new`),
`admin-purge-test-data` redeployed. The form, search box and admin page are in the preview and need
**publish (Update)** to reach the live PWA. The phone can drain its queue now: the table is live.

## Task 0 — as found, before any change
1. Policies on `venues_new`: **one** —
   `"Read venues_new, test venues only to their own"`, `SELECT`, roles `{anon,authenticated}`,
   `qual: (NOT is_hidden_test_venue(venue_id))`, `with_check: null`. No INSERT/UPDATE/DELETE/ALL policy.
2. Grants: `anon` and `authenticated` each held **every** table privilege (ACL `arwdDxtm`: SELECT,
   INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER). (`information_schema.role_table_grants`
   returns no rows to the read-only role, so this is from `has_table_privilege` and `pg_class.relacl`.)
   With RLS on and no write policy, the PWA form's insert was therefore **already refused** (RLS), so
   the form has been failing for users since the June policy drop.
3. `USR-%` or `source = 'user_submitted'` venues: **0** rows (min/max `created_at` null). Nothing to list.
   `venues_new` holds 696 rows.
4. `user_venue_submissions`: **0** rows (no status groups).
5. `to_regclass('public.venue_requests')`: **null** — it did not exist in any form.

## Task 1 — `public.venue_requests`
Created as written (columns, checks, both indexes, no FK on `venue_id`), with these differences:
- **`user_id` references `public.user_profiles(id) ON DELETE CASCADE`, not `auth.users(id)`.** Lovable's
  platform rule forbids new tables pointing at `auth.users`. `user_profiles.id` *is* the auth user id
  and is itself deleted with the account, so a request still goes when the account goes. All 8
  accounts have a profile row (made by the sign-up trigger). Column name and type are unchanged, so
  the phone's body and master's copy are unaffected.
- **`REVOKE ALL … FROM PUBLIC, anon, authenticated` first.** This database still gives new `public`
  tables every privilege to `anon`/`authenticated` by default (the first attempt's own check caught
  it and rolled back). Then `GRANT SELECT, INSERT` to `authenticated`, `ALL` to `service_role`.
- Policies: INSERT and SELECT exactly as specified.
- Caps trigger `venue_requests_caps` → `venue_requests_enforce_caps()` (SECURITY INVOKER; the caller
  can count their own rows). Skipped for `auth.role() = 'service_role'` and for rows with no `user_id`.
  Messages: `venue request limit reached: 5 requests in 24 hours` / `… 20 requests pending`, both
  `check_violation` (PostgREST 400, code `23514`).
- **One addition:** a `BEFORE INSERT` trigger runs before `ON CONFLICT DO NOTHING` sees the duplicate,
  so a phone resend at the cap would have answered 400. The trigger lets through a `request_id` the
  caller already has; the resend stays a harmless 2xx.

## Task 2 — PWA form
`VenueSubmissionForm.handleSubmit` now makes one insert into `venue_requests` (row built by
`src/lib/venueRequest.ts` `buildVenueRequest`, table as specified). The three old inserts are gone.
Prop `onSubmitted` is replaced by `onRequested(name)`; `VenueSearch` closes the form and puts the
name in the search box; nothing is added to favourites. Toasts as worded (success shown for 12 s);
cap = code `23514`; any other error is shown. Reserved-name check, postcode/GPS and "Did you mean"
untouched. `user_venue_submissions` untouched.

Note: with the name left in the search box the result panel again reads "We don't have “<name>” yet
/ Add <name>". That is what was asked; say if the panel should read differently after a request.

## Task 3 — admin page
"Venue requests (new)" sits above the old list (now headed "Earlier submissions"): count by status,
newest 200 rows, `user_id` first 8 characters, no buttons. The page's gate is unchanged — and it is
only sign-in plus the database rules (the route has no admin check of its own; a non-admin sees
only their own requests there, and the old list empty).

## Task 4 — `venues_new`
`REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.venues_new FROM anon, authenticated;`
(TRUNCATE added by me: it is not subject to RLS.) **No policy was dropped** — there was none to drop.
The SELECT policy with the 292 filter is unchanged.
`find-venue-email` (client at line 88) and `send-venue-report` (line 22) both create their only
client with `SUPABASE_SERVICE_ROLE_KEY`; both `venues_new` updates use it. No change needed.

## Verify
1. Above. PASS
2. Test login, REST: `POST venues_new` → 403 `42501`; `PATCH venues_new?venue_id=eq.AW-GRAFHAM` → 403 `42501`. PASS
3. Phone-shaped POST with `Prefer: resolution=ignore-duplicates` → 201; again → 201; one row, `source: phone`. PASS
4. Another user's `user_id` → 403 (RLS); `status: approved` → 403 (RLS); PATCH / DELETE own row → 403. PASS
5. Requests 2–5 → 201; sixth → **400** `23514` "venue request limit reached: 5 requests in 24 hours";
   a resend of the first at the cap → 201. PASS
6. Not signed in: POST → 401, GET → 401. PASS
7. No second Lovable test login exists. Covered inside the migration instead (run as the Claude
   fixture user's id: sees 0 of the Lovable login's rows). PASS in SQL, **not** run over REST.
8. Preview, test login: "Lovable Zzq Tarn", stillwater, postcode LE15 8BL → one row
   (`source pwa`, `water_type_id 1`, Rutland, `full_query "Lovable Zzq Tarn Rutland East Midlands"`,
   52.667916, -0.63371, `user_notes "postcode: LE15 8BL"`, pending). The only write was
   `POST venue_requests`; 0 `USR-` venues, 0 `user_venue_submissions`, 0 favourites; toast shown; form
   closed; name in the search box. PASS
9. `/admin/venue-submissions` showed the row and "pending: 1" — **as the test login** (own row). The
   owner's all-rows view was not opened. PARTIAL
10. **Not run.** `send-venue-report` sends a real email and `find-venue-email` needs a venue with a
    website to scrape; neither function was changed and `service_role`'s privileges were not touched.
11. Purged twice (`venue_requests: 5`, then `1`); table empty. The purge did **not** cover
    `venue_requests`; it now does (by `user_id`), deployed.

The 20-pending cap, `source: master` refused for a user, and the service role being uncapped are
checked in `supabase/tests/295_venue_requests.sql` (ran inside the migration; test rows removed).
4 new unit tests (`src/lib/venueRequest.test.ts`); 157/157.

## For Claude
- The phone's FK target differs from the draft (see Task 1). A request from an account without a
  `user_profiles` row would answer 409; there is none today.
- Rollback as written, plus `GRANT TRUNCATE` if you want the exact old state (not recommended).
