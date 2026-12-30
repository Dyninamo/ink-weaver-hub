# 338 — High water on chalk and limestone

Applied; `get-venue-advice` redeployed.

Copied `day_state.ts`, `card_lines.ts`, `advice_bands.ts` and `day_state_cases.json` unchanged from `lovable instructions/338_files/` into `supabase/functions/_shared/`; all four byte-verified. The bands file has no content change. Updated safety regressions and the advice spec.

263/263 shared and venue-advice unit tests pass, including all 153 master day-state cases (10 regenerated). High/rising chalk retains its plan and returns `river_high` first with kind `stop`; explicitly groundwater limestone is covered too. The existing rising-river handler test now asserts no `mark_edge`; no prior hand-written test expected both ids. Generic ordering/style already respects the classifier and `kind`, so no handler or card identifier list needed changing. Only flood/hot-river stops still remove plans.

Master's unchanged bands classify only chalk as groundwater by default; limestone needs `response: 'groundwater'`. This prompt leaves that existing mapping and the handler adapter unchanged.

Typecheck: build OK. Independent review: clean. Unit tests only; Claude probes live afterwards.

Credits this prompt used: 1.60 recorded at the check, not the final total.
Credits remaining on the account: 41.72 at the check.
