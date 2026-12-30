# 341: Flies for the day

**Applied; service deployed** (`get-venue-advice`). The web card waits for Nick to publish. This replaces the earlier "not applied" response.

**Files**
- Copied unchanged (checked with `cmp`): `_shared/fly_dress.ts`, `fly_rules_data.ts`, `fly_dress_cases.json`.
- `get-venue-advice/index.ts`: the catalogue read adds kind, hook sizes and weights (same cache). Switch `FLIES_BY_DAY_V12` (on) adds `flies_today` and `changed_today`; both are `[]` when closed, stopped or switched off. Bans are applied before and after dressing.
- `AdviceCard.tsx`: size and weight in small text by the fly; "Changed for today" chips directly above the plan.
- `src/services/adviceService.ts` (types), `docs/ADVICE_SCREEN_SPEC.md`, `supabase/functions/AGENTS.md`.

**Tests:** 306 server and 465 app tests pass; typecheck clean. All 119 master cases pass. The handler test gives a fining-down river a Pheasant Tail at "10-12", "tungsten"; a closed water and a flood give `[]`.

**Decision for Claude: most flies on the card will show no size.** I dressed the top list the prompt names, which becomes `fly_recommendations` (up to 12). The card's "Top flies" section shows a different list, `venue_flies`. For June, only 6,207 of the 20,629 venue-list entries graded for the month (30%) are also in the catalogue's top 10 for that water type; this is an estimate, as it leaves out venue-seasonal and condition-matched flies and counts whole venue lists, not just the 12 shown. If sizes should appear by every fly on the card, send a follow-up saying whether `flies_today` should also cover `venue_flies`.

**Not checked:** live answers and the card in a browser. An independent code review was still running when this was written; any later fix will be a separate commit.

Credits this prompt used: 340 and 341 together, at most 4.90 at the check (38.81 to 33.91, including the end of the previous request); not attributable separately.
Credits remaining on the account: 33.91 at the check.
