# 269 — practice ("Home") sessions count toward no venue

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it and the
checks under "Verify" pass.
**Origin:** Lovable's exhaustive run (`responses/lovable_2_…`, F2), decided by the owner on
2026-12-07: **Home sessions are practice and count toward no venue**, as on master, where the
nightly pull already skips every session whose venue is "Home" (`Database/sync/pull_diary.py`,
`SKIP_VENUES = {"home"}`).

Today `compute-session-summary` ("Tier 3", around line 614) falls back to the user's
`user_profiles.home_venue_id` whenever the venue name matches nothing, which for a session called
"Home" is always. So a 12-minute practice session became a Grafham summary (10 fish per hour),
`angler_venue_stats` and `venue_stats` for Grafham were rewritten from it, and 13 Home sessions sit in
`session_summaries` under real venues. The same fallback would file any other unmatched name (an
"Unknown" session, a typo) under the angler's home water.

**Scope:** `supabase/functions/compute-session-summary/index.ts` and one data clean-up. No other
function, table or page.

## Task 1 — no venue for practice, and no "home water" fallback

In `compute-session-summary`, before the venue lookups:

```ts
// 269: Home is practice (owner, 2026-12-07; as master's pull_diary SKIP_VENUES). It counts toward
// no venue, so no venue-relative summary is written for it.
const vn = (session.venue_name ?? '').trim().toLowerCase()
const isPractice = vn === 'home' || vn.startsWith('home (') || vn.startsWith('__home__')
if (isPractice) {
  console.log(`[compute-session-summary] Practice session ${session_id} (venue_name="${session.venue_name}"); no venue stats`)
  return new Response(null, { status: 204, headers: corsHeaders })
}
```

and **remove Tier 3** (the `user_profiles.home_venue_id` fallback). A session whose name matches no
venue then takes the existing "genuinely venue-less" path (204, no venue stats), which is what it is.

Check first whether anything on the session page needs a `session_summaries` row to render (the Stats
tab, the diary list totals). If something does, say so in the response instead of changing it; the
summary for practice sessions must not be written with a venue either way.

## Task 2 — clean up the summaries already written

```sql
-- 269: practice sessions' summaries, filed under real venues by Tier 3.
CREATE TABLE IF NOT EXISTS public._bak_269_home_summaries AS
  SELECT ss.* FROM public.session_summaries ss
  JOIN public.fishing_sessions fs ON fs.id = ss.session_id
  WHERE lower(trim(fs.venue_name)) = 'home'
     OR lower(trim(fs.venue_name)) LIKE 'home (%'
     OR lower(fs.venue_name) LIKE '\_\_home\_\_%';
ALTER TABLE public._bak_269_home_summaries ENABLE ROW LEVEL SECURITY;   -- service role only
DELETE FROM public.session_summaries ss USING public._bak_269_home_summaries b WHERE ss.id = b.id;
```

Report the row count and the distinct `(user_id, venue_id)` pairs in the backup. Then, for each pair,
recompute `angler_venue_stats` (`compute-angler-stats`) and, for each distinct `venue_id`,
`venue_stats` (`compute-venue-stats`), and report each pair's figures **before and after**
(sessions, fish, last session date).

## Verify

1. Grep the deployed function for `isPractice` and confirm `home_venue_id` no longer appears in it.
2. `_bak_269_home_summaries` count reported; `session_summaries` has no row for a Home session.
3. The owner's Grafham `angler_venue_stats` no longer includes any Home session (before/after given).
4. Ending a new Home session (any account the owner agrees to) returns 204 from
   `compute-session-summary` and writes no `session_summaries` row.
5. Master's tour (`python scripts/tools/pwa_e2e_tour.py --only diary`) still passes: a real-venue
   session (Grafham) still gets its summary.

## Rollback

Restore Tier 3 from git. To restore the summaries:
`INSERT INTO public.session_summaries SELECT * FROM public._bak_269_home_summaries;`
then recompute the same pairs again.
