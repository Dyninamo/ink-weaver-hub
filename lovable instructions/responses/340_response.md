# 340: One voice, the read of the day

**Applied and deployed** (`get-venue-advice`). This replaces the earlier "not applied" response: the files arrived in `4b141d4`.

**Files**
- Copied unchanged (checked with `cmp`): `_shared/read_lines.ts`, `read_lines_data.ts`, `read_lines_cases.json`.
- `get-venue-advice/index.ts`: switch `READ_V11` (on). New `read_lines`; `read_text` is those lines joined, or `null` when empty, closed or stopped. `condition_advice` comes from `selectRules`. New `versions: { bands, read_lines }`, present whatever the switch says. With the switch off, `buildReadText` and the effect-sorted rules return and `read_lines` is left out.
- `src/services/adviceService.ts` (types), `docs/ADVICE_SCREEN_SPEC.md`, `supabase/functions/AGENTS.md`.

**Tests:** 306 server and 465 app tests pass; typecheck clean. All 153 master cases pass against both the case data and the deployed `READ_LINES`.
- No handler test pinned old `buildReadText` wording. `src/lib/prompt315.test.ts` runs a slice of the handler, so it now runs with the switch on and off.
- The Python self-test sample was not supplied; the `selectRules` test uses its own sample for water_temp, wind, temperature.

**Behaviour to know:** `read_text` follows the prompt's rule, so with no forecast it is no longer always `null`: a river with a gauge reading can still show its river line.

**Not checked:** live answers, paid Ghillie text. An independent code review was still running when this was written; any later fix will be a separate commit.

Credits this prompt used: 340 and 341 together, at most 4.90 at the check (38.81 to 33.91, including the end of the previous request); not attributable separately.
Credits remaining on the account: 33.91 at the check.
