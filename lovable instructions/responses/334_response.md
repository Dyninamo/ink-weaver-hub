# 334 — River or beat in the PWA search

Applied. No server functions or tables changed; web changes await publishing.

- Files: `src/lib/beatChoice.ts`, its test; `src/components/VenueSearch.tsx`, its test; `src/components/advice/AdviceCard.tsx`, its test; `docs/ADVICE_SCREEN_SPEC.md`; `roadmap.md`.
- Search always offers **I don't know: the whole {river}**, selecting the river id. Fresh device GPS (≤200 m, <10 minutes) orders direct beats by km and suggests only an unambiguous beat within 1 km, with no shared position or rival within 0.2 km. Both GPS paths retain accuracy/timestamp. Sections stay above direct beats and their own beats now sit immediately beneath each section.
- Whole-river cards show the exact plain note below safety/species lines. Implementation detail: the existing service response has no venue level or beat count, so the card makes a scoped, read-only directory lookup (including beats under sections), without changing the service contract. A failed lookup shows no guessed note. Section beats remain alphabetical; GPS choice follows the helper's direct-parent rule.
- Verification: **445/445 app unit tests pass**, including all specified helper cases, stale/missing GPS metadata, whole-river and suggested-beat selections, section nesting and card-note ordering. Typecheck clean. No browser checks, live calls or paid AI calls; Claude probes afterwards.
- Other pickers checked: Dashboard/Home uses this `VenueSearch`, so receives the fix. `/queries` has a separate flat venue picker; onboarding's home-water picker, session start (`DiaryNew`) and mid-session `VenuePickerOverlay` are also flat and select rivers directly. None of these expands a river while preventing its selection; left unchanged.

Credits this prompt used: not visible
Credits remaining on the account: not visible
