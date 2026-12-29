# 317 — Applied

## Files changed
- New: `src/lib/features.ts`, `features.test.ts`, `src/pages/More.tsx`, `src/components/advice/diaryLines.ts`, `diaryLines.test.ts`.
- Updated: `src/layouts/AppShell.tsx`, `src/App.tsx`, `src/pages/Diary.tsx`, `src/services/adviceService.ts`, `src/components/advice/AdviceCard.tsx`, `AdviceCard.test.tsx`.
- Documentation: `docs/ADVICE_SCREEN_SPEC.md` updated first to preserve the existing shared-screen rule; `roadmap.md` updated.

## Screens
- Main navigation: Diary, Map, Advice, More. More replaces Settings; the header profile button is removed. More is active at `/more`, `/settings` and its subpaths, exactly as specified.
- More: “Everything else”, “More”, Tackle → Saved rigs, Account and settings → Settings and account / Delete account; subtitles and chevrons, no icon squares. All unfinished features stay hidden. Existing Settings rows and public delete-account page are unchanged.
- Timeline: title and session/fish totals stay; the four header shortcuts are removed.
- Advice (both `/queries` and `/results`): Precip / Rain (7d), no Day trend, numeric fly scores and positive venue-atom counts, rain-estimate note for known rain bands, no zero-report footer wording. Closed cards show only the header, closure notice, rules and venue notes, even when the answer still carries other content.
- “Anglers' diaries here” renders whenever diary_detail is defined (null included), with the supplied phone wording for summaries, thin-session warning, flies, methods and timed hours. Existing wide-screen map and closing line remain.

## Verification
`bun run test --maxWorkers=2`: **42 test files, 342 tests passed**. Includes requested visibility and diary wording cases, closed full-content card, null diary detail, zero reports, rain/unknown/gauge notes and fly score/atom cases. Latest platform typecheck: **build OK**.
No browser, signed-in, live-service or database checks; unit tests only as requested. No server changes or migrations. Not published; Claude's screen checks remain outstanding.

## Differences
Used React Router links for More rows (same visual treatment as Settings NavRow). Updated the shared advice specification outside src as required by the existing project rule; application changes are src-only. No other features built.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
