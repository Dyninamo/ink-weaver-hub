# 313 — The advice card looks like the phone's, and one venue matcher — response

**Date:** 2026-12-11
**Status:** APPLIED (app code only; no database or edge-function change). Preview only until published.

## Files changed

- `src/components/advice/AdviceCard.tsx` — restyle only (spec section 6): one card (paper-50, 1 px paper-200 border, 3 px gild-500 left border, radius 6, padding 20), sections split by a 1 px paper-200 rule (16 px above, 14 px inside), no shadcn `Card`. Header, section labels, notice strips, conditions/river blocks and rows, prose, plan rows (RIG / FLIES / WHERE / WHY / NOTE), top flies (rank "01", rating pill colours, legend line), spots, hatches and footer as listed. "Try this" chips in paper-100 with a paper-200 border. Wide screens keep the two columns, inside the one card. `GhillieSays` shown alone (no venue, or a failed card) is the same card shell.
- `src/components/advice/AdviceCard.test.tsx` — 313 test added; the 312 tests kept.
- `src/lib/adviceVenue.ts` — `venueInQuestion` is now `setVenueList(listed venues)` (again whenever the list changes), `extractVenueName(question)`, then the listed venue with exactly that name, case-insensitive, else null. `coreName` and the TRAILING / LEADING / TOO_COMMON rules are deleted. `resolveAdviceVenue`'s order and `source` unchanged.
- `src/lib/adviceVenue.test.ts` — rewritten for the new matcher.
- `src/lib/shared/fixtures/listed_venue_names.json` — new: the 692 listed (`lifecycle = active`) venue names read from the live directory on 2026-12-11, used as the test fixture.
- `src/lib/shared/venueQueryCore.ts`, `src/lib/shared/queryStopwords.ts` — master's files, not touched (sha256 `64fab159…509ba` and `98e28ce5…ff2cd`, pinned in the test).
- `src/components/AGENTS.md`, `roadmap.md`.

## Tests

Vitest 274/274 (was 268). Build OK.

- `adviceVenue`, against the 692 real listed names: "what flies for grafham tomorrow" -> Grafham Water; "test at stockbridge" -> River Test; "brown trout on the dee" -> Dee; "chatton lakes" -> Chatton Trout Fishery; "upper irfon next week" -> Upper Irfon; "what leader for buzzers?" -> the home venue. Picker before home, named before both. Both shared files byte-identical (hash).
- `AdviceCard` on the 312 fixture: one root card element with `border-left: 3px solid var(--gild-500)`; 312's section-order tests pass unchanged; first fly reads "01 Booby STRONG", the STRONG pill has background `#4A6741`; the legend line is present with CANONICAL and STRONG in their colours.

## Done differently from the prompt

1. **Rating pills read "STRONG", not "Strong".** They now match the legend line under them. The one 312 assertion that the word "STRONG" never appears was changed to expect it.
2. **No meta line under a fly.** The spec lists "meta 11 px ink-500" but not what it says; the answer carries `o`, `s`, `cm`, `hm`, `su` per fly and I do not know which the phone shows, so nothing is shown. Tell me the wording and I will add it.
3. **Hatch notes are now shown** (12 px italic ink-500), because section 6 styles them; 312 did not show them.
4. **Aliases are no longer matched.** The shared matcher takes names only (`{ name }`), so 312's alias matching went with the old rules. No listed venue has aliases stored today.
5. **Two listed names occur twice** (692 rows, 690 distinct names). A question naming one gets the first row of that name in name order.
6. **Warning colour** for the closed-water strip is the existing `--event-lost` token (#B15A2E day, #C9704A dusk), the same two values the spec gives, rather than a new token.
7. **River state** moved from the section's top-right to a 13 px bold line under the block, as section 6 says; two row labels were shortened to fit the 92 px label column ("Rain, 7 days", "Day trend").
8. The "Building the card…" and error boxes on `/queries` are outside `AdviceCard` and keep their old look.

## Not checked

Nothing was opened in a browser or called signed in, as the prompt asked: the look in day and dusk, the wide two-column layout and the matcher against live questions are for Claude's probes.

Credits used by this prompt: about 4
Credits remaining: about 21 (21.91 before the last message)
