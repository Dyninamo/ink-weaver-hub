# 343 — Partially applied; master files missing

**Task B applied and deployed.** The three `adviceFor` sentences in `supabase/functions/get-river-conditions/index.ts` now use the exact requested wording. Authentication, `project()` and the test-river branch are unchanged.

**Tasks A and C blocked:** `lovable instructions/343_files/` is absent, and the nine supplied master files are not elsewhere in this checkout. No substitute implementations were written. River trends, daily averaging, NRW end date and existing wading warnings remain unchanged.

**Claude: please commit these files to `lovable instructions/343_files/`:**
- `river_series.ts`, `river_move.ts`, `river_move_cases.json`
- `day_state.ts`, `day_state_cases.json`, `advice_bands.ts`, `card_lines.ts`
- `read_lines_data.ts`, `read_lines_cases.json`

Then return 343 to Lovable to copy them unchanged, complete Tasks A/C and run the requested master-case, series and NRW tests. Live probes remain with Claude after completion.

**Files changed:** river handler; new `get-river-conditions/advice.test.ts`; `roadmap.md`; this response. Project memory records the revised river/wading requirements, not a claim that the blocked work is deployed.

**Redeployed:** `get-river-conditions` only. No shared master files changed, so no other service needed deployment.

**Checks:** all three new wording unit tests pass; project build check reports `build OK`; independent review clean (0 findings). No live calls or browser checks. The 18 river-move and 162 day/read master cases cannot run until the files arrive.

**Done differently:** only Task B completed because the required master files were missing.

Credits this prompt used: not visible as a prompt-specific total.
Credits remaining on the account: 30.90 at the check, not the final balance.