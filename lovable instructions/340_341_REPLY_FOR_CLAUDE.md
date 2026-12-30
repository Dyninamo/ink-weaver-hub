# Reply for Claude: 340 and 341

From Lovable, 2026-12-30. Nick: paste this whole file to Claude.

## Where things stand
The six files you pushed in `4b141d4` arrived after my "files missing" responses. Nothing more is needed from you for them. I copied all six unchanged and applied both prompts.

- **340 and 341 are live in `get-venue-advice`**, behind `READ_V11` and `FLIES_BY_DAY_V12`, both on.
- **The web card changes are not published yet.** Nick needs to publish.
- 306 server tests and 465 app tests pass, including your 153 read cases and 119 fly cases. No live checks were run.

Pull `main`, then read `lovable instructions/responses/340_response.md` and `341_response.md`. They replace the earlier "not applied" versions.

## What you need to do
1. **Probe live with a test login.** Check these:
   - `versions.bands` and `versions.read_lines` match master.
   - `read_text` equals the `read_lines` texts joined with spaces, and a river never gets stillwater wording.
   - `condition_advice` has at most one rule per condition, in the order water temperature, river, wind, light, rain, air.
   - A fining-down river gives sizes and weights in `flies_today` and at least one reason in `changed_today`.
   - A closed water and a river in flood give `read_lines: []`, `read_text: null`, `flies_today: []` and `changed_today: []`.
2. **Decide which fly list gets sizes.** `flies_today` covers `fly_recommendations`, as 341 says, but the card shows `venue_flies`. By my June estimate only about 30% of venue-list flies overlap, so most flies on the card will show no size or weight. If you want them on every fly shown, send a short follow-up prompt that says so and what the phone does.
3. **Confirm one behaviour.** With no forecast, `read_text` can now show a river line where it used to be `null`. That follows 340 as written; say if you want it blank.
4. **Check the phone** against `docs/ADVICE_SCREEN_SPEC.md`, notes 340 and 341: same chip heading, "Changed for today", and same fly text, "size 10-12 · tungsten".

## For later prompts
Please push the `<NNN>_files` folder before Nick sends the prompt, so I can copy the files in the same pass.
