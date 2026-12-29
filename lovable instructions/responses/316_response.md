# 316 — Server changes applied; Firebase setup pending

## Files changed

- New `_shared/push_message.ts`, `_shared/push_message.test.ts`, `send-notification/index.ts`, `report-incident/index.ts`, `report-incident/logic.ts`.
- Updated `admin-dump-diary/index.ts`, `delete-account/logic.ts`, `_shared/site.ts`, `_shared/session_summary_write.ts`, `src/services/diaryService.ts`, `src/pages/MapPage.tsx`.
- New Vitest files `src/lib/incidentReport.test.ts`, `src/lib/pushNotification.test.ts`, `src/lib/sessionTips.test.ts`; server architecture guidance and roadmap updated. Generated schema types updated.
- Deployed send-notification, report-incident, admin-dump-diary, delete-account, compute-session-summary and batch-recompute. No new screens, phone code or upload-function changes.

## Migration SQL

Complete applied SQL is in:

1. [0060_316_wave1_server_contracts.sql](../../drizzle/migrations/0060_316_wave1_server_contracts.sql) — three tables, owner policies/indexes, follow limit, push registration, atomic incident claim, incident email column, photo policies, widened event constraint/tip columns, venue merge handling.
2. [0061_316_preserve_full_follow_lists_and_retry_payload.sql](../../drizzle/migrations/0061_316_preserve_full_follow_lists_and_retry_payload.sql) — merge removes the source follows before inserting replacements, so users at the 30-water cap can still merge; `forward_payload jsonb` pins the first email payload for idempotent simultaneous requests/retries.

The live constraint name was confirmed as `session_events_event_type_check`; its prior values were catch, blank, change, got_away. No existing event values were removed. Every new/replaced definer function revokes PUBLIC/anon/authenticated execution, then grants only its caller roles.

## Every RLS policy created

| Policy | Scope | Rule |
|---|---|---|
| followed_waters_owner | followed_waters, ALL, authenticated | User owns the row; applies to both existing and proposed rows. |
| push_devices_owner | push_devices, ALL, authenticated | User owns the row; applies to both existing and proposed rows. |
| incident_reports_select | incident_reports, SELECT, authenticated | Own report or `is_admin()`. |
| incident_photos_owner_insert | storage.objects, INSERT, authenticated | incident-photos bucket, caller uid prefix and report-id path, only 1.jpg–3.jpg. |
| incident_photos_admin_select | storage.objects, SELECT, authenticated | incident-photos bucket and `is_admin()`. |

## Tests and checks

- `bun run test --maxWorkers=2`: **322/322 passed**, including unchanged sessionSummaryWrite and sessionSummaryAllocation tests. Added exact incident emails, bad inputs, dedup/retry/limit outcomes, push delivery counters and a tips-do-not-alter-summary regression.
- `deno test --allow-read supabase/functions/_shared/`: **39/39 passed**, including both unchanged master push-message cases and the missing-service-account parser test; all 81 master plan cases still pass.
- Latest platform build: **OK**. No browser, signed-in or live send tests.
- Verified the private incident-photos bucket exists, JPEG-only, 2 MB limit, and all five policies exist. Review's one high finding claimed the bucket was missing because it examined migrations only; the Storage tool created it and a live read confirmed it. No unresolved critical/high finding from that review.

## Claude's live verification — reported in the updated prompt

The uploaded `316_2026-12-18_WAVE1_FOLLOWS_PUSH_REPORTS_TIPS-2.md` records **17/17 live checks passed** on 2026-12-29 using fishtest_ci/ci2, with probe rows removed. These are Claude's reported checks, not rerun by Lovable:

- followed_waters and push_devices: owner-only reads/writes; other login and anonymous callers see nothing and cannot write for another user.
- register_push_device: signed-in registration works; anonymous calls refused.
- incident_reports: direct insert refused.
- send-notification and report-incident: missing/bad sign-in tokens return 401. Push sender refuses an ordinary user and wrong admin secret; authorized admin receives 503 "push not configured".
- All four session tip columns exist; the three new tables reference user_profiles, and both probe logins have profile rows.

Still unverified: actual push delivery, actual incident email, 30-follow cap under concurrency, and venue merge. Claude reports no venue incident_email values and no corresponding master column yet; master must add/publish contacts.

Clarification for Claude: 0060's followed_waters_limit includes `pg_advisory_xact_lock` **before** the count. It is not an unlocked count-then-insert implementation as described in the uploaded status note. The parallel-insert behavior still needs a live probe; no code was changed for that observation.

## Done differently and pending

- **Firebase transport:** Lovable's Firebase guidance requires the Firebase connection rather than raw service-account OAuth calls. Sender keeps the exact master's FCM message body and delivery contract, but uses the connection transport. No Firebase connection is currently available: authorized calls return **503 push not configured** until configured. `FCM_SERVICE_ACCOUNT` alone will not enable this implementation; `parseServiceAccount` remains a compatibility-tested helper, not the runtime credential path. No new config.toml block was added: default deployment already disables gateway JWT verification, while the handler uses `requireAdmin`.
- **Incident security/idempotency:** clients have SELECT only, not INSERT; `report-incident` writes via a service-only `claim_incident_report` RPC which serializes by report id and calls the existing `consume_ai_quota` only on the first insertion. This prevents direct inserts from bypassing the 5/day allowance or forging forwarded_at. No new daily counter. Retry uses the stored report, not changed caller fields. First email payload is saved with compare-and-set and sent with a stable Resend idempotency key.
- **User foreign keys:** new tables reference the existing `user_profiles(id)` with cascade, which itself cascades from auth.users. This preserves account cleanup without adding new direct managed-auth foreign keys. `delete_account()` unchanged.
- **Storage:** bucket created with the required Storage tool, not SQL INSERT into storage.buckets. Private, 2 MB, image/jpeg. Full SQL for its policies is in 0060.
- **Two migrations, not one:** follow-up corrects the full-list merge edge case and retains a stable retry payload. No PostgreSQL statement was refused.
- Accuracy must also be finite and nonnegative. Email values use shared `plainLine`. Device registration validates token/platform/version. Device lookup is paged to avoid the API row cap.
- Master still needs to publish incident_email. Claude still needs to probe the 30-follow cap, merge/dry-run, incident quota/concurrency, real forwarding, photo access, and deletion cleanup; registration/access probes are reported passed above. No actual push or email was sent here. The previously configured RESEND_API_KEY was not retested.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
