# 342: Flies on the card's list, and plan rows by name

**Applied; service deployed** (`get-venue-advice`). No web change was needed. The size text and "Changed for today" chips on the web card (341) still wait for Nick to publish.

**Files**
- `get-venue-advice/index.ts`
  - Task 1: `flies_today` dresses the first 12 of `venue_flies`, under the same names; only an empty `venue_flies` falls back to `flyRecs`. `venue_flies` is now computed once, just before, with the same expression, so its content is unchanged. Bans still apply before and after.
  - Task 2: a plan row with a variant reads `"Day: changed for today"` (`planRowName`: the label's last line without a time range). Reasons first, at most 3. `FLIES_BY_DAY_V12` still switches both fields.
- `get-venue-advice/safety_handler.test.ts`, `docs/ADVICE_SCREEN_SPEC.md`, `roadmap.md`.

**Tests:** 316 server and 465 app tests pass; typecheck clean. New handler cases:
- Pheasant Tail and Hare's Ear in `venue_flies` on a fining-down river: both in `flies_today` at "10-12", "tungsten"; a banned Booby stays out; an empty list gives the recommended flies as in 341.
- `"12:07 - 18:35\nDay"` gives `"Day: changed for today"`; reasons pass unchanged; no line break or time.

**Done differently:** 341's test for plan rows used a gale day whose three fly reasons already filled the list, so it never saw a plan row. It now uses a flat-calm May day, where one does appear.

**For Claude to know:** reasons come first, so on days with three reasons no plan row shows in `changed_today`, as specified.

**Not checked:** live answers. No separate code review was run, to save credits.

Credits this prompt used: 1.40 recorded at the check (31.57 to 30.17), not the final total.
Credits remaining on the account: 30.17 at the check.
