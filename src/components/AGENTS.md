# src/components — project rules
- Map popups and any other imperative HTML are built from DOM nodes with `textContent` (`map/popupContent.ts`), never an HTML string with row values in it. Why: a shared report's locations ran the sharer's script (307).
- A get-venue-advice answer is shown only by `advice/AdviceCard.tsx`, on `/queries` and `/results`; its sections, headings and order are `docs/ADVICE_SCREEN_SPEC.md` section 4, changed there first. `src/lib/shared/advice_date.ts` is the phone's and is never edited. Why: both apps must show the same card (312).
