# 320 response — 29 December 2026

Applied; three changed services deployed. Web changes are not published. No test login, browser session or live send was used.

## Changed files
- Legal/sign-in: `src/lib/legal.ts`, `legal.test.ts`, `src/pages/Auth.tsx`, `src/contexts/AuthContext.tsx`, `src/config/site.ts`.
- Ghillie: `src/hooks/useGhillieConsent.ts` and its test, `src/components/advice/GhillieConsentDialog.tsx`, `src/pages/Queries.tsx`, `src/components/diary/AskGhillieOverlay.tsx`.
- Settings/export: `src/pages/Settings.tsx`, `src/lib/diary/accountExport.ts` and its test, `diaryExport.test.ts`. Master's `diaryModel.ts` and `diaryExport.ts` unchanged.
- Advice/results/privacy: `src/pages/Results.tsx`, `VenueDetail.tsx`, `src/components/advice/AdviceCard.tsx` and its test, `src/services/adviceService.ts`, `supabase/functions/get-venue-advice/index.ts`, `docs/ADVICE_SCREEN_SPEC.md`.
- Reports: `supabase/functions/send-venue-report/{index,compose,compose.test}.ts`, `src/components/diary/VenueOutreachDialog.tsx`.
- Outcomes: `src/lib/diary/eventNotes.ts` and its test, identical `supabase/functions/_shared/event_notes.ts`, `src/components/diary/CatchEditForm.tsx`, `supabase/functions/upload-diary-events/index.ts`.
- Fonts/icons: `package.json`, `bun.lock`, `src/main.tsx`, `src/index.css`, `src/styles/tokens.css`, `src/components/FishingMap.tsx`. Also `src/lib/prompt320.test.ts`, generated database types, project rules and roadmap.

## Migration
`drizzle/migrations/0064_320_web_privacy_and_parity.sql` applied: agreements, signup trigger/backfill, server objection date, raw-report EXECUTE revoked and catch outcome backfill. All final migration assertions passed; read-back confirms RLS, two policies, no anonymous table access and no authenticated report execution.

**Catch backfill: 29 rows** (29 candidates before, zero remaining after). Only `kept_released` was updated: the only update trigger is `diary_stamp_edited_at`; it changes `edited_at` only with a signed-in `auth.uid()`, not this privileged migration. The delete-only tombstone trigger did not run.

## What the screens now show
- **Sign-up:** the exact phone age/terms/privacy/sharing sentence with linked policies; Google also shows the conditional account-creation version. Email signup supplies `test-1`; Google records pending terms after sign-in without blocking it.
- **Ghillie:** first question opens “Before you ask the Ghillie”, the full provider/history explanation, policy link, “Not now” and “Agree and ask”. Decline sends no question and leaves the venue card usable; “Read and agree” reopens it. Mid-session questions use the same consent.
- **Settings:** About and legal has privacy, terms, support and deletion, then the free objection row. Objecting asks for confirmation with “Keep sharing” first; an existing objection shows its date and withdraws directly. “What we store” now distinguishes stored, anonymous shared and never-shared information.
- **Exports:** catch CSV, session CSV and full account JSON; all growing reads are paged, child rows use 200 session IDs per chunk, and errors prevent partial downloads. Success reports the session count.
- **Fishery report:** the address, exact subject/body and display-name warning; sending disabled until preview succeeds. Cooldown/opt-out shows its existing sentence and only Skip. Typed-address suggestions unchanged.
- **Catch edit:** phone outcome and plain notes display correctly, and saving keeps phone metadata.
- **Venue:** raw Recent reports removed. Objectors get the hidden-points sentence instead of shared catch points.
- **`/results`:** common advice card, then rod average, methods, diary network, personal performance and the historical “Your record here” card, when their data exists. Legacy branch unchanged.

## Verification and differences
- **380/380 app tests**, **2/2 Deno report tests**, latest platform **typecheck OK**, `git diff --check` clean. Independent review: **0 critical, 0 high**.
- Deployed `send-venue-report`, `upload-diary-events`, `get-venue-advice`; auth unchanged. No server consent refusal added.
- Agreement table revokes authenticated defaults too, then grants SELECT/INSERT only; explicit identity-sequence and service-role grants added. No SQL statement was refused. Historical objection dates are copied before the new stamping trigger is installed.
- Export pagination uses exact counts and actual returned page lengths, so a service cap below 1,000 cannot truncate it. A “Download ready file” button remains available after generation for browsers that lose download activation during long reads.
- Report event/profile/opt-out/cooldown read errors now log and stop, rather than treating a failed read as empty facts or permission to send. Preview with no stored address returns `no_email`, never saves a suggestion; non-boolean preview (including null) returns 400.
- Source checks confirm no Google Fonts/unpkg references in the three named files. Production `dist` scan and browser/download/send verification were not run; Claude should probe the live services and published screens.
- Server CONTACT_EMAIL and MAIL_FROM remain unchanged. Claude still needs to supply the sender redacted in 319.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
