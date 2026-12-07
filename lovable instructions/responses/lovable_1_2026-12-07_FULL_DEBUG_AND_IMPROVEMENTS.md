# lovable_1 — Full debug and suggestions for improvement

- Date: 2026-12-07, 21:29–21:50 UTC
- Requested by: Nick Dyne ("a full debug along with suggestions for improvement")
- Scope: the whole PWA project (client, edge functions, database, dependencies, running app)
- **Nothing in the app, the database or the deployed functions was changed.** This is a report only. The only file added is this one.
- Not a numbered prompt; there is no matching instruction file.

## 1. Summary

The app is healthy at the surface: it type-checks, builds, all 48 tests pass, every page opens signed in and signed out without a crash, and the database is under no pressure. The debug found **three real faults** and a list of weaknesses worth scheduling.

| # | Severity | Finding | Status |
|---|---|---|---|
| A1 | High | `auto_end_stale_diary_sessions(p_max_age_hours)` can be called by anyone, signed in or not. With a small argument it would end every active diary session and return each session's user id and venue | Confirmed by privilege check; not exercised |
| A2 | High | `increment_notable_fish_witnesses(p_fish_id)` can be called by anyone, bypassing `witness-notable-fish`; repeated calls inflate a fish's witness count and its first call adds 5 confidence points | Confirmed by privilege check; not exercised |
| A3 | High | "Share by text message" calls `share-via-sms`, which does not exist: no source in the repo and the live endpoint answers 404 | Confirmed live |
| B1 | High | 1 critical, 6 high, 8 moderate advisories in production dependencies | From the dependency scan |
| B2 | Medium | The whole app ships as one 2.37 MB script (665 kB gzipped); no page is loaded on demand | Measured from a production build |
| B3 | Medium | `public/icon-192.png` is really 1024×1024 and 869 kB; it is also the Apple touch icon | Measured |
| B4 | Medium | Admin pages have no client-side admin check; any signed-in user can open them (the backend still refuses their actions) | Read from code |
| B5 | Medium | No app-wide error boundary: a render error on most pages blanks the screen | Read from code |
| C  | Low | Lint debt, data-fetching pattern, branding inconsistencies, duplicate requests, housekeeping — see section 5 | Mixed |

## 2. What was run

| Check | Result |
|---|---|
| Type check (`oj typecheck -b --noEmit`) | Clean, exit 0 |
| Tests (`vitest run`) | 9 files, 48 tests, all pass |
| Production build (`vite build`) | Succeeds; one chunk of 2,371 kB (665 kB gzip), CSS 214 kB (39 kB gzip) |
| Lint (`eslint .`, ignoring `.oj-cache` and `dist` on the command line) | 466 errors, 37 warnings across 262 files |
| Security scan (forced, 21:25 UTC) | 7 findings, all info level (public-read catalogue tables) |
| Dependency scan (fresh) | 15 advisories across 6 packages |
| Database linter | 40 security items (1 error, 27 warnings, 12 info), 35 performance items |
| Database health | Up; memory 38 %, disk 12 %, 9/90 connections, 459.8 MB data, no exhaustion alerts |
| Slow-query statistics | See 4.3 |
| Backend logs (functions, database errors, sign-in errors, 7-day window) | Only six function calls returned and no database or sign-in errors. The log store evidently holds much less than seven days here, so **this is not evidence of a quiet week** |
| Browser crawl, signed in as the owner, 1280×1800 | 23 routes opened; no page errors |
| Browser crawl, signed in, 390×844 phone | 8 routes; no horizontal overflow |
| Browser crawl, signed out | 5 routes; protected route redirects to `/auth?redirect=…` |

The crawl only opened pages. It clicked nothing, submitted nothing, started no diary session and made no paid AI call.

## 3. Confirmed faults

### A1. Anyone can end every active diary session

`public.auto_end_stale_diary_sessions(p_max_age_hours integer DEFAULT 12)` is `SECURITY DEFINER` and `has_function_privilege` returns true for both `anon` and `authenticated`. It is reachable at `/rest/v1/rpc/auto_end_stale_diary_sessions`. The argument is not bounded, so `0` (or a negative number) matches every active session with `source = 'diary'`, sets `is_active = false`, stamps `end_time`, and returns `ended_user_id` and `ended_venue_name` for each.

The only legitimate caller found is the cron job `auto-end-stale-diary-sessions` (`*/30 * * * *`), which runs inside the database and does not need the public grant. Nothing in `src/` or `supabase/functions/` calls it.

Suggested fix (one migration):

```sql
REVOKE EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer) TO service_role;
```

Optionally also clamp the argument inside the function (`GREATEST(p_max_age_hours, 6)`).

I did not call the function to prove it; there were 0 active diary sessions at the time of the check, but I still left it alone.

### A2. Anyone can inflate a notable fish's witnesses

`public.increment_notable_fish_witnesses(uuid)` is `SECURITY DEFINER`, executable by `anon` and `authenticated`. It adds 1 to `n_witnesses` with no check that a `fish_witnesses` row exists, and on the first call adds 5 to the confidence score, which can move the verification tier.

Its one legitimate caller, `witness-notable-fish/index.ts:77`, uses a service-role client (line 19–21), so the public grant is not needed.

```sql
REVOKE EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid) TO service_role;
```

### A3. Text-message sharing is dead

`src/services/shareService.ts:91` invokes `share-via-sms`. There is no `supabase/functions/share-via-sms` folder, and `POST /functions/v1/share-via-sms` returns `404 {"code":"NOT_FOUND"}`. `ShareDialog.tsx` still offers the SMS route (`handleSendSMS`, line 196) and would create the share links first, then fail on sending. Project memory describes a Twilio SMS integration (10/hour, E.164, 160 characters), so the function existed once.

Either restore the function or remove the SMS option from the share dialog. This needs the owner's decision.

### Other anon-executable definer functions (reviewed, lower risk)

| Function | Assessment |
|---|---|
| `purge_expired_verification_codes()` | Deletes only codes expired over an hour ago. Harmless but should be service-role only |
| `increment_share_view(text)` | Public by design (share pages are public). A caller who knows a token can inflate its view count |
| `get_share_link(text)`, `suggest_venues(text, int)` | Public by design; both bounded |
| `get_my_group_ids()`, `get_my_profile_id()`, `is_group_admin(uuid)`, `current_user_managed_venue_ids()`, `current_user_writable_venue_ids()` | RLS helpers keyed on `auth.uid()`; return nothing for anon. Could be revoked from `anon` for tidiness; they must stay executable by `authenticated` |
| `handle_new_user()` | Trigger function; not callable as an RPC in practice |

The linter's single **error**, "Security Definer View `public.public_profiles`", is the deliberate split from prompt 228: the view exposes only `profile_id`, `display_name`, `avatar_url`. Left as is; worth an ignore note so it stops resurfacing.

## 4. Weaknesses

### 4.1 Dependencies (B1)

| Package | Installed | Worst | Advisory | Fix |
|---|---|---|---|---|
| `maplibre-gl` | 4.7.1 | critical | XSS sanitizer bypass in `DOM.sanitize()` | 5.24.1 (major upgrade; the map pages need retesting) |
| `react-router-dom` | 6.30.1 | high | XSS via open redirects, ReDoS in `matchPath`, several open-redirect variants | 6.30.4 clears the 6.x ones; three are fixed only in 7.18.x |
| `@supabase/supabase-js` | 2.80.0 | high | `ws` memory-exhaustion and memory-disclosure (transitive) | update `ws` to ≥ 8.23.0 |
| `recharts` | 2.15.4 | high | `lodash` code injection and prototype pollution (transitive) | update `lodash` |
| `zod` | 3.25.76 | high | memory exhaustion on oversized collections | 4.6.6 (major) |

Whether the app actually reaches the vulnerable `maplibre-gl` code path was not analysed. The router advisories matter most here because `/auth?redirect=…` takes a path from the URL; `ProtectedRoute` builds that value itself, but the page that consumes `redirect` should be checked to accept only same-origin paths starting with a single `/`.

### 4.2 Front end

- **Bundle (B2).** `src/App.tsx` imports all 26 pages and the 6 manager pages statically. Leaflet, MapLibre, Recharts and the six admin pages are downloaded by every visitor, including on the landing page. Converting the routes to `React.lazy` with a `Suspense` fallback, starting with `/admin/*`, `/manager/*` and `/map`, is the cheapest large win. The build also warns that four dynamic imports (`supabase/client`, `eventLogger`, `flyService`, `pendingWriteQueue`) are pointless because the same modules are imported statically elsewhere.
- **Two map libraries.** `FishingMap.tsx` uses Leaflet; `src/components/map/*` uses MapLibre. Consolidating on one removes a large dependency.
- **Icons (B3).** `icon-192.png` is 1024×1024 / 869 kB, declared as 192×192 in `manifest.json` and used as `apple-touch-icon`. `icon-512.png` is 13 kB. Re-export the 192 icon at its real size.
- **Error handling (B5).** Only `ResultsErrorBoundary` and `FishingMap` catch render errors. A boundary around `<Routes>` would turn a blank screen into a recoverable message.
- **Admin pages (B4).** `/admin/upload`, `/admin/db-status`, `/admin/test-advice`, `/admin/recompute` and `/admin/venue-submissions` are wrapped only in `ProtectedRoute`. Only `AdminEvents` checks the user id. The edge functions and RLS refuse non-admin actions, so this is not a data leak, but a non-admin can see the tooling. A shared `AdminRoute` wrapper would close it.
- **Data fetching.** 197 `useEffect` calls against 6 `useQuery`/`useMutation` calls; server data is mostly fetched in effects with local state. There is no shared caching, de-duplication or retry. Two visible symptoms from the crawl:
  - an invalid share link (`/share/<bad>`) called `get-shared-report` **four times**;
  - an invalid group invite (`/social/join/<bad>`) queried `social_groups` **three times**, each a 406 because `GroupJoinView.tsx:35` uses `.single()` where `.maybeSingle()` is meant. There are 20 `.single()` calls in `src/`; each one that can legitimately find no row produces a 406 in the console.
- **Hook dependency warnings.** 18 `react-hooks/exhaustive-deps` warnings. The ones most likely to be real stale-value bugs: `LiveSessionLayer.tsx:140,157` (start/current position), `MapPage.tsx:214` (`activeSession.venue_id`), `VenueSearch.tsx:278`, `VenuePinMarker.tsx:48` (ref read in cleanup).
- **Type safety.** `strict`, `strictNullChecks` and `noImplicitAny` are off; 448 explicit `any` (133 `as any` in `src/`). The heaviest files: `get-ai-advice-v2` (43), `batch-recompute` (38), `compute-session-summary` (29), `AdminUpload.tsx` (24), `ChangeFlow.tsx` (19), `diaryService.ts` (19). Not a fault today, but it is why the type check passing says less than it should.
- **Large files.** `get-ai-advice-v2/index.ts` 1,373 lines, `VenueSearch.tsx` 1,172, `DiaryEntry.tsx` 950, `Results.tsx` 903, `AdminUpload.tsx` 903, `diaryService.ts` 772. `Results.tsx` now carries two full layouts (pre-264 and venue-advice); once `VENUE_ADVICE_V5` has been stable for an agreed period, deleting the old path would halve it.
- **Rollback switches.** `MATCH_V2`, `ADVICE_V3`, `PROSE_FACTS_V4`, `SAVE_QUERY_V5`, `VENUE_ADVICE_V5` are all on, and none has been exercised in its off position since it was added. `AGENTS.md` requires the old paths to stay. Suggest agreeing a retirement date per switch so the dead paths do not accumulate.
- **Lint config.** `eslint.config.js` ignores only `dist`; adding `.oj-cache` stops a plain `eslint .` linting generated bundles. Easy lint wins that are not `any`: 7 `prefer-const`, 4 `no-useless-escape` in `find-venue-email`, 2 empty `catch` blocks in `pendingWriteQueue.ts:63,104`, 7 unused `eslint-disable` comments, one `@ts-ignore` in `LostFlow.tsx:71`.
- **Dead routes.** `SocialFeed.tsx` and `Leaderboard.tsx` do nothing but redirect to `/diary`. If the social layer is parked, the routes and the display-name gate around them can go; if not, they are unfinished.
- **Known display fault.** The Order Flies header shows "Invalid Date" (seen during prompt 264, left untouched then). Cause not traced in this pass.

### 4.3 Database

- **Table scans from outside the app.** The heaviest statement by far is a paged read of `weather_daily (location, date)` ordered by `location, date` with `LIMIT/OFFSET`: 28,330 calls, mean 152 ms, 72 minutes of database time in total. Similar offset-paged full reads exist for `session_events` (5,576 calls, mean 100 ms), `weather_daily (id, location, date, granularity)` (2,040) and `fishing_sessions` (1,613). The PWA does not issue these; they look like the master pipeline paging whole tables over the REST API. Offset paging gets slower the deeper it goes. Keyset paging (`WHERE (location, date) > (…) ORDER BY location, date LIMIT n`) or a single export through a service-role function would remove most of this load. **This is a guess about the caller** — confirm on the master side.
- **`weather_daily`** is 560,057 rows and 183 MB (87 MB of it indexes), about 40 % of the database. Worth deciding whether old daily rows need to stay online.
- **`venue_slices`** is 75 MB for 897 rows (large JSON per venue) and is public-read. Any `select *` on it is expensive; the client should name columns. It also has overlapping policies ("Public can read", "Service write", "Admin emails can write") evaluated together on every read — the service-role policy is redundant because the service role bypasses RLS.
- **27 foreign keys without an index.** Most are on small catalogue tables and do not matter. The ones on tables that grow with users are worth indexing: `leaderboard_entries (group_id | profile_id | venue_id)`, `card_replies (parent_reply_id | profile_id)`, `notable_fish (session_id)`, `social_cards (venue_id)`, `user_venue_history (venue_id)`, `user_venue_favourites (venue_id)`, `fishing_sessions (leader_id)`.
- **`pg_trgm` is installed in `public`.** Moving it to an `extensions` schema clears the linter warning; `suggest_venues` and the venue search would need their `search_path` checked.
- **Unused tables.** `angler_profiles` (11,560 rows) and `app_events` show no reads at all since the statistics were last reset; `flies_legacy_20260423` is a dated backup still publicly readable. Candidates for archiving.
- **Scheduled work.** The only cron job is `auto-end-stale-diary-sessions`. `lapse-affiliations`, `poll-session-weather` and `generate-venue-cards` exist as functions but nothing in the database schedules them. If they are meant to run on a timer, they currently do not (unless something outside this project calls them).
- **Housekeeping.** `query_cache` holds 40 rows, 7 of them expired; nothing purges expired rows. Small now, unbounded later. 703 rolled-back transactions since boot are consistent with the rollback-based regression suites (prompt 257), not a fault.
- **Security scan.** The 7 remaining findings are public-read rules on catalogue tables (`youtube_atoms`, `rods`, `report_sources`, `flies`, `colours`, `depths`, `flies_legacy_20260423`). All info level, all consistent with the "catalogue data is public-read" exception already in project memory. `youtube_atoms` (17,331 rows) and `report_sources` deserve a second look as to whether they are really catalogue data.

### 4.4 Edge functions

- **Every function was found to reference a caller check** (`gate`, `requireAdmin`, a user lookup, or a secret). This is a pattern count, not a line-by-line audit of each of the 41 functions.
- **CORS is defined two ways.** 22 functions carry their own inline `Access-Control-Allow-Origin: '*'` block; the rest use `_shared/cors.ts`. One shared helper would make a future tightening a one-file change.
- **Input validation.** Only `publish-table` validates its body with a schema. The others parse JSON and read fields by hand. The upload and advice functions are the ones where a schema would pay off first.
- **`supabase/config.toml` lists 24 of 41 functions.** The 17 unlisted ones run with the platform default for token verification. That works today, but the behaviour of each function then depends on a default rather than a stated setting.
- **Legacy advice paths.** `get-fishing-advice` (v1) and `get-basic-advice` are still deployed, and the client still imports v1. With `VENUE_ADVICE_V5` on, v1 is no longer a fallback for real venues; it can be retired once the pre-264 path is.

### 4.5 PWA

- `sw.js` caches every same-origin GET it sees under one cache name (`fishing-intel-v2`) with no size limit or expiry; old hashed bundles accumulate on devices until the cache name is bumped.
- It pre-caches only `/`, the favicon and the manifest, so a first offline launch works only if the scripts were fetched earlier.
- `manifest.json` says "Fishing Intelligence" / "FishIntel"; the page title is "Fishing Intelligence" on every route; the landing page headline is "AI-Powered Fishing Advice" with no brand name; the sign-in page says "It's Catching!"; the app header says "it's catching."; the domain is `itscatching.uk`. One name everywhere would help both recognition and the installed-app label.
- The landing page still advertises "Email Delivery" and "Claude AI" as headline features and does not mention the diary, which is now the main surface.
- Per-route `document.title` is never set, so browser history and shared links all read "Fishing Intelligence".

### 4.6 Things seen in the running app

- **Dashboard has two headers.** The app shell's "it's catching." bar sits above the older blue "Fishing Advice" bar, which has its own avatar, sign-out button and a "Dashboard / My Diary" tab row that duplicates the bottom navigation. On a phone this takes roughly a fifth of the first screen.
- In the preview, the Debug button sits on top of the Settings item of the bottom navigation. It is development-only, so the published app is unaffected, but it blocks that item while testing on a phone-sized preview.
- The venue search placeholder is cut off at phone width ("Search by name, river, region, or post…").
- `/venue/<unknown>`, `/results` with no state, bad share links and bad invite codes all show a clear message. The not-found page logs a `console.error`, which is noise in error monitoring.
- React Router prints two v7 future-flag warnings on every page; setting `v7_startTransition` and `v7_relativeSplatPath` on `BrowserRouter` silences them and prepares for the upgrade in 4.1.

## 5. Suggested order of work

1. A1 and A2: one small migration revoking the two public grants (plus `purge_expired_verification_codes`). Low risk, closes the two real holes.
2. A3: decide whether text-message sharing is restored or removed.
3. Dependency updates that are not major versions: `react-router-dom` 6.30.4, `ws`, `lodash`. Then plan `maplibre-gl` 5 with a map retest.
4. Lazy-load routes and fix the 192 icon.
5. App-wide error boundary and an `AdminRoute` wrapper.
6. Replace `.single()` with `.maybeSingle()` where no row is a valid answer; remove the duplicate share-link and invite requests.
7. Master side: confirm and replace the offset-paged table reads.
8. Index the user-growth foreign keys; drop the redundant `venue_slices` service policy; purge expired `query_cache` rows on a schedule.
9. One brand name across manifest, title, landing and sign-in; per-page titles; merge the Dashboard's two headers.
10. Agree retirement dates for the five rollback switches and the v1 advice function.
11. Longer term: move server data to TanStack Query page by page; reduce `any` in the six heaviest files; split the 900+ line files.

## 6. What this debug did not cover

- No interactive flows: starting, recording or ending a diary session; logging a catch; requesting advice; sharing; onboarding; password reset; Google or Apple sign-in; the manager portal beyond its no-access page.
- No offline behaviour, install flow, or real-device test. No iOS Safari.
- No published-site check; everything ran against the development server with the live backend.
- No load or performance measurement in a browser (no Lighthouse run).
- Edge functions were not read line by line; 4.4 rests on pattern searches and the earlier hardening prompts (246–250).
- A1 and A2 were confirmed from privileges and function source, not by calling them.
- Backend logs covered only a handful of recent calls, so intermittent production errors would not have shown.
- The open items already on `roadmap.md` (258 NRW check, 262 data from master, 264 unchecked paths, 265 browser checks) are unchanged.
- The phone app and the master pipeline are separate repositories and were not examined.
