# 335 — River or beat at session start

Applied to the PWA; web changes await publishing.

## Files changed
- `src/pages/DiaryNew.tsx`: selecting a river checks its direct beats before committing the venue; the selected beat's id is retained for session creation.
- `src/components/diary/VenuePickerOverlay.tsx`: same intermediate choice; switching records the selected venue's id and name, and Home clears the id.
- `src/components/diary/SessionBeatChoice.tsx`: shared step with the exact requested heading, nearby suggestion, whole-river choice, ordered beats/distances and Back to the list. Uses 334's unchanged `beatsOf` / `beatChoiceFor` helpers.
- `src/components/diary/SessionVenuePickers.test.tsx`: 14 tests covering both pickers, deferred choice, whole river/beat ids and names, no-beat venues, Back, GPS suggestions and Home.
- `roadmap.md`: completion and external checks.

## Verification
459/459 app unit tests pass (61 files), including the 14 new picker tests and all 16 existing beat-helper cases. Latest platform typecheck: build OK. No live calls, test-login sessions or browser checks, as requested. Claude should probe both pickers live after publishing.

## Implementation details / differences
- Direct active beat rows are fetched by parent id and level, paged through the existing access rules; no server, table or service changes.
- Session start requests device GPS only after beats are found. Mid-session uses the existing recorder's last fix, not a second watch. Both use the unchanged freshness/accuracy/ambiguity rules.
- A failed beat lookup offers retry, the whole river and Back rather than silently treating the river as having no beats.
- The existing mid-session picker previously changed the name without updating a real venue's id. It now writes the chosen id too, as this prompt explicitly requires.
- Home placement, water-type controls and the name-lookup fallback for typed/query-string venues remain. `/queries` and onboarding were not changed.

Credits this prompt used: 3.30 recorded at the check; current request still in progress, not the final total.
Credits remaining on the account: 50.38 at the check.