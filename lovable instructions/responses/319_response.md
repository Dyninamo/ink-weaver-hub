# 319 — Applied; sender and master actions pending

## Changes
- `delete_account` now keeps **all** sessions ownerless unless `delete_shared=true`, preserves each sharing stamp, removes personal text/photos and off-water positions/trails, clears rod names, retains weather and summaries, and recomputes venue figures. Dry-run counts follow the same rule. Delete screen wording updated; no new deletion tick box.
- New `admin-retention-sweep/{index,logic}.ts`: admin auth first, default dry run, recursive/paged transcript removal in batches of 100 before deleting the bucket; old diary logs capped at 2,000 per call with `more`. No live purge called. `delete-account/{index,logic}.ts` removes transcripts from BUCKETS and tolerates missing buckets; `prompt310.test.ts` extended.
- `submit-notable-fish/{index,strip,strip.test}.ts`: caller-owned paths only, JPEG/PNG/WebP metadata removal while preserving image bytes/ICC; invalid files removed with 415; only taken-at/edit/distance metadata stored; session ownership/venue replaces photo GPS verification; storage path replaces public URL.
- `create-share-link/{index,expiry}.ts`, `useShareLink`, both share dialogs: ordinary links expire after 30 days, Keep this link leaves expiry null. Copy Invite now creates the same expiring link. `GroupJoinView`/`groupInvite` validate the token on opening and joining; repeated group invite creation refreshes only that group's token.
- `_shared/fcm_auth.ts`, its Deno test, `send-notification`, `push_message`: direct Google RS256 assertion/token exchange, one token per call, no Lovable connection/key transport; missing FCM_SERVICE_ACCOUNT still gives 503. Message body, counters and stale-token handling unchanged.
- `_shared/site.ts` and `src/config/site.ts`: contact defaults to hello@itscatching.fish; .uk site/app URLs unchanged. **MAIL_FROM unchanged**, as Nick asked.
- `_shared/advice_privacy.ts`, `get-ai-advice-v2`, `advicePrivacy.test.ts`: review found ownerless private summaries would evade the old preference-only filter. Shared advice now also requires the retained session's shared_for_advice stamp; callers still get their own private advice. Summaries remain for venue session counts.
- Removed the two deleted passport tables from `upload-terminology` and the AdminUpload choices. Added retention/expiry/invite tests and server guidance; generated types refreshed.

## SQL and drops
- [0062 full SQL](../../drizzle/migrations/0062_319_ownerless_sessions_and_privacy.sql): nullable summary owner, distance helper, deletion replacement, metadata backfill/client-write policy removal, 30-day defaults/backfill, service-only retention_sweep and daily 03:15 UTC job, passport drops and rollback-only checks.
- [0063 follow-up SQL](../../drizzle/migrations/0063_319_clear_unpaired_altitude.sql): removes altitude even without a coordinate pair, counts changed event-position rows, repeats extended rollback checks.
- **Drops requested in Task 6 all applied:** user_profiles.angler_id, angler_type_weights, angler_profiles. No additional table/column drops. The migration ran under current permissions without a separate approval card.
- Regression checks kept shared/private sessions ownerless, preserved the false sharing stamp, retained near catches and one trail point, removed far positions/unpaired altitude, retained the ownerless summary, verified delete_shared removes both sessions, and verified 13-month events are removed while 11-month events stay. All test writes/deletions rolled back; Lovable test profile remains.

## Answers
1. Before changes, **notable-fish was already private and had 0 objects**. A later read still showed private/0; no bucket-setting change was needed. Metadata backfill leaves 0 rows with location/device metadata.
2. **Not exercised live**, per the prompt. The sweep explicitly lists every nested folder and removes all discovered objects before deleteBucket; failed list/remove never deletes the bucket. session-transcripts was already empty (0 objects), so no actual removal pass or deleteBucket call was made here.

## Checks and differences
- **360/360 app tests, 46 files**; **48/48 Deno tests**, including unchanged master push cases and 81 plan cases; latest platform typecheck **build OK**. Seven affected functions deployed. No browser, signed-in, real push/email or live purge tests.
- Review's one high finding fixed and covered by unit tests; no second review requested. Two migrations instead of one: the second closes the unpaired-altitude edge case. Storage SQL UPDATE was not used: the bucket was already private.
- New group-invite expiry checks and obsolete upload-option removal were necessary to keep existing paths consistent. Google token exchange accepts only Google's known token endpoints. Hosting move 318 stays on hold; no AI or sign-in provider changed.

## For Claude
- **What exact MAIL_FROM sender name/address replaces the redacted Task 7 value?** Nick asked you to supply it here. Existing sender secret/default remain unchanged.
- Nick adds FCM_SERVICE_ACCOUNT later; no Firebase connector was created. Master calls `admin-retention-sweep` with `{action:"empty_transcripts",dry_run:false}` once, then nightly `{action:"sweep",dry_run:false}`. Master removes the phone transcript-purge code when the bucket is gone.
- Claude probes live behavior/concurrency, real sends and photo access. Publish for web wording/share controls. Master's advice ingestion must continue honoring the retained shared_for_advice stamp.

Credits used by this prompt: not visible
Credits remaining on the account: 126.06 at the latest balance check (before final deductions)
