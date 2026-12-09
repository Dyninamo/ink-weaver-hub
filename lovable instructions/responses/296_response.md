# 296 — response (applied 2026-12-09)

**Status:** database change applied (migration `0044_provisional_venues_and_request_venue`); `request-venue`,
`admin-update-venue-requests` and eight changed functions deployed. The form and search box are in the
preview and need **publish (Update)** to reach the live PWA. The phone can post to `request-venue` now.
All test rows are purged: 0 `UR-` venues, 0 requests, 696 venues, all `active`.

## Task 1 — schema
As written, additive only.
- `venues_new.lifecycle` (default `active`, the five values); partial index on non-active rows.
- `venue_requests`: the eleven columns, `source` widened to `phone|pwa|master|passport`, index on
  `(provisional_venue_id, user_id)`. The user INSERT policy now also requires **every** new column to be
  unset (`provisional_venue_id`, all `decision*`, `merge_target_venue_id`, `snooze_until`, `pulled_at`
  NULL; both demand counts 0), not only the two named.
- Caps trigger: applies to any row with a `user_id` and `source` `phone|pwa`, **whoever writes it**
  (it no longer looks at the role). Undecided = `pending`, `provisional`. A resend of a known
  `request_id` still passes.
- `venue_aliases` as specified, plus an index on `venue_id`. No access for anon/authenticated.
- `publish-table` has **no table allowlist** (`sync_register` takes any public base table), so nothing
  to add: register `venue_aliases` with key `alias_norm, venue_id` from master.

## Task 2 — who sees a provisional venue
`public.can_see_venue(venue_id, lifecycle)` (SECURITY DEFINER, STABLE; EXECUTE for anon, authenticated,
service_role because the policy serves visitors too) and the `venues_new` SELECT policy is now
`USING (can_see_venue(venue_id, lifecycle))`: the 292 test rule AND (listed, or own provisional, or admin).

Every place checked:

| Place | What it does with `venues_new` | Change |
|---|---|---|
| SQL `suggest_venues` | name suggestions (called by the two advice functions) | now filters with `can_see_venue`; under the service role nobody is the caller, so only listed venues are suggested |
| `venue_stats` policy (was "anyone", `true`) | public figures per `venue_id` | now `can_see_venue_id(venue_id)` (new helper: false when the venue exists and the reader may not see it) |
| `get-venue-advice` | resolves the venue by id or name | listed venue, or a provisional one the caller asked for; otherwise the normal "not found" answer. Advice for a provisional venue is **never cached** (the cache is shared) |
| `get-ai-advice-v2` | name lookup; archetype venue-name list; ilike fallback suggestions | lookup as above; the two lists read listed venues only |
| `ask-ghillie` | water type of the venue in the request (id or name) | as above; an unusable venue is treated as no venue |
| `submit-notable-fish` | checks the venue exists; reads its position | as above ("Venue not found" for someone else's) |
| `_shared/session_summary_write.ts` (`compute-session-summary`, `batch-recompute`) | name → `venue_id` for the summary | a listed venue wins; a provisional one only for a session of one of its requesters. `session_venue_map` (master's explicit map) unchanged |
| `poll-session-weather` | position of the session's own `venue_id` | none (owner's own session) |
| `send-venue-report`, `find-venue-email` | contact email of a `venue_id` in the body | **none** — see "For Claude" |
| `admin-purge-test-data`, `admin-upsert`, `upload-taxonomy`, `admin-dump-diary` | admin only | none (purge extended, Task 6) |
| SQL `is_hidden_test_venue_name`, `current_user_managed_venue_ids`, `merge_venue`, `retire_venue`, `venue_reference_columns` | test rule / manager scope / admin tools | none |
| Views | none reads `venues_new` | — |
| `leaderboard_entries`, `social_cards`, `venue_daily_cards`, `notable_fish` policies | group / affiliation / own rows | **none** — see "For Claude" |

The shared rule is `_shared/venue_visibility.ts` (`pickUsableVenue`, `isRequester`), tested.
Admins are not given rejected/merged venues by these services (only by the table policy).

## Task 3 — `request-venue`
As specified. Notes:
- New writes answer **201** (`provisional` and `aliased`); a replay of a known `request_id` answers 200
  with the same body. A replay of a 295-style pending row answers `{ status: 'pending', venue_id: null }`.
- Candidates come from **one read as the caller** (the table policy decides what they may see) plus
  the service role's read of provisional venues, then haversine in TypeScript. I did **not** add the
  SQL bounding box: the name rule needs every venue's name anyway (the key cannot be computed in SQL
  without a second port), so a box query would re-read a subset of the same ~700 rows.
- `confirm_venue_id`: unknown, rejected/merged, or a test venue hidden from the caller → 404. A caller
  who is already a requester of that provisional venue gets the same answer and no second row.
- NOT NULL columns with no value from the request: **`region_id` = 6** when none (or an unknown one) is
  sent; **`country` = 'England'** (column default; the request has no country, so the Reykjavík test
  venue was "England"). `search_text` = lower(name county region-name) so the requester can find it.
  The angler's `notes` are stored in `user_notes` (`notes` stays master's).
- Log line: `[request-venue] user=<8 chars> outcome=<…> candidates=<n>`.

## Task 4 — normaliser
`_shared/venue_name.ts`, `_shared/venue_name.test.ts` (Deno), cases file copied byte-identical (`cmp`).
```
venue_name normalise: 3852 / 3852
ok | 1 passed | 0 failed
```
Vitest skips `supabase/functions/**/*.test.ts` (they are Deno tests).

## Task 5 — PWA form
Calls `request-venue` (`source: 'pwa'`, one `request_id` for the question and the answer).
Candidates step, both toasts, 429 toast, select + favourite as specified.
- **The place is now required** (postcode or "Use my current location", which asks the browser when
  the search had no position). The service needs a pin; the form used to call it optional.
- **The old client-side "Did you mean" (name contains) is removed**: the service's step replaces it, and
  two questions in a row was worse. Say if you want it back.
- Reserved names: one list in `_shared/reserved_venue_names.ts`, used by the form and the service.

## Task 6 — master's path
1. `admin-dump-diary`: both tables added. It ordered every table by `id`; these two have none, so
   they order by `request_id` and by `alias_norm, venue_id`.
2. `admin-update-venue-requests`: as specified, one transaction through SQL
   `admin_update_venue_requests(p_rows, p_insert)` (service role only). Answer:
   `{ updated, unknown_request_ids, inserted, already_present }`. Inserts may carry any request column
   except `user_id`, `user_notes` and the `decision*` fields; `request_id`, `queried_name` and `source`
   (`master|passport`) are required; an existing `request_id` is left alone and reported.
3. `admin-purge-test-data`: deletes `UR-` venues that are still provisional and whose every requester
   is a purged user, after their requests and sessions. Reported as `deleted.venues_new`.

## Verify
1. 3,852 / 3,852 (above). PASS
2. Not signed in: `request-venue` 401, `admin-update-venue-requests` 401. Test login:
   `admin-update-venue-requests` 403, `admin-dump-diary?table=venue_requests` 403. PASS
3. As the Lovable test login:
   a. "Grafham Water" at its pin → `candidates` [`AW-GRAFHAM`, reason `name`, 0 m]; 0 rows written. PASS
   b. "Grafam Water" at its pin → `AW-GRAFHAM`, reason **`pin`** (0 m, same water type; pin ranks
      above close name). 3 km away the same typo gives `close_name` (unit test). PASS
   c. "Lovable Zzq Tarn" 64.1466, −21.9426 → 201 `provisional`, `UR-2a1a1ae1`; same body again → 200,
      same answer; one venue, one request. PASS
   d. Test login reads it over REST; anon → `[]` (by id and by search). **No second Lovable test login
      exists**, so "another angler" ran inside the migration as the Claude fixture user's id: 0 rows
      from `venues_new`, `venue_stats` and `suggest_venues`. PASS in SQL, **not over REST**
   e. Join: in SQL (a request row for the second id → they can read it). Candidate ranking with
      `provisional: true` and the join branch are unit-tested. **Not run over REST** (same reason).
   f. "Home" → 400. Requests 2–5 → 201; the sixth → **429** `{ error: 'limit', detail: 'venue request
      limit reached: 5 requests in 24 hours' }`; a replay at the cap → 200. PASS
4. **Not run as a second login** (none). Covered by `pickUsableVenue` tests and the SQL above. As the
   requester, `get-venue-advice` (no prose) for the `UR-` venue → 200, and nothing was cached for it.
5. Preview, test login, position set 100 m from Lovable Test Stillwater: "Add Lovable Zzq Mere" →
   "Is it one of these?" with "Lovable Test Stillwater — 100 m away" → "No — it's a different water" →
   toast, venue selected and starred (`request-venue` answered 200 then 201). The new-session screen
   lists it. A session row at that `venue_id` was then created over REST as the test login (201) —
   **the session wizard itself was not clicked through**. PASS / PARTIAL
6. Admin secret: `demand_users = 2` → 200 `{ updated: 1, unknown_request_ids: ['req_nope_1'] }`, row
   updated; `user_id` → 400, row unchanged; 501 rows → 400. `admin-dump-diary` for both tables → 200. PASS
7. Purge: dry run and real run both `venue_requests: 5, venues_new: 4, fishing_sessions: 1,
   user_venue_favourites: 1`; afterwards 0 requests, 0 `UR-` venues. PASS

Tests: `supabase/tests/296_provisional_venues.sql` (ran inside the migration), 18 Vitest cases in
`src/lib/venueRequest.test.ts`; 171/171.

## For Claude
- **A second Lovable test login** would let 3d, 3e and 4 run over REST. Say if you want one made.
- **Ids on shared rows.** A requester's real session at a provisional venue can still put its `UR-` id
  (no name) on rows other anglers can read: `leaderboard_entries` (group or global), `social_cards` and
  `venue_daily_cards` (group / affiliation). Not changed; `venue_stats` is. Test sessions write none.
- `send-venue-report` / `find-venue-email` take any `venue_id`; for a provisional venue they find no
  email, and an `email_override` would be saved on it. Not changed.
- A test login's provisional venue is offered as a candidate to real anglers nearby until it is purged.
- Rollback as written; also restore `venue_stats`' `true` policy and `suggest_venues`' old filter if
  you want the exact old state.
