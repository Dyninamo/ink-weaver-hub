// 312. Run: deno test --allow-read supabase/functions/ask-ghillie/logic.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { adviceBlock, buildSystemPrompt, checkDate, dateLine, londonToday, isHoursQuestion, ACCESS_HOURS_QUESTION, fishingHoursLine } from "./logic.ts";

const fixture = JSON.parse(
  await Deno.readTextFile(new URL("../../../src/lib/shared/fixtures/get_venue_advice_grafham_20261213.json", import.meta.url)),
);
const NOW = new Date("2026-12-11T15:00:00Z");

Deno.test("329: known boats append fishery-set boat times to calculated fishing hours", () => {
  const plan = [{ from: "07:30", to: "11:04" }, { from: "15:11", to: "16:38" }];
  const sunset = "2026-12-31T15:56";
  const original = "Fishing hours (from the plan): 07:30 to 16:38; fishing ends 42 minutes after sunset (15:56).";
  assertEquals(fishingHoursLine(plan, sunset, true),
    "Fishing hours (from the plan): 07:30 to 16:38; fishing ends 42 minutes after sunset (15:56); boat times are set by the fishery for the day.");
  assertEquals(fishingHoursLine(plan, sunset, false), original);
  assertEquals(fishingHoursLine(plan, sunset), original);
});

Deno.test("329: boat-times line applies only to known boats without a bank-only choice", () => {
  const caveat = "boat times are set by the fishery for the day";
  for (const access of [undefined, "boat"] as const) {
    assert(adviceBlock({ ...fixture, boats: true }, "2026-12-31", undefined, access).includes(caveat));
  }
  assert(!adviceBlock({ ...fixture, boats: true }, "2026-12-31", undefined, "bank").includes(caveat));
  for (const boats of [false, null, undefined]) {
    assert(!adviceBlock({ ...fixture, boats }, "2026-12-31").includes(caveat));
  }
});

Deno.test("329: every advice prompt forbids invented boat details and states the hours rule", () => {
  const rule = '- Never invent boat details: skippers or boatmen, boat times, numbers of boats, engines or prices, unless the advice gives them. If the angler asks when to fish or about opening hours on a water with boats, give the bank hours from the "Fishing hours" line and say that boat times are set by the fishery for the day.';
  for (const boats of [true, false, null, undefined]) {
    for (const access of [undefined, "boat", "bank"] as const) {
      for (const open of [true, false]) {
        const prompt = buildSystemPrompt({ kind: "advice", advice: { ...fixture, boats, season_status: { open } }, date: "2026-12-31", access });
        assert(prompt.includes(`- Never contradict the plan, the fishery rules or the season.\n${rule}`));
      }
    }
  }
});

Deno.test("327: fishing ends 42 minutes after sunset, not before", () => {
  assertEquals(fishingHoursLine([{ from: "07:30", to: "11:04" }, { from: "15:11", to: "16:38" }], "2026-12-31T15:56"),
    "Fishing hours (from the plan): 07:30 to 16:38; fishing ends 42 minutes after sunset (15:56).");
});
Deno.test("327: fishing ends before sunset", () => {
  assert(fishingHoursLine([{ from: "07:30", to: "15:30" }], "15:56").includes("26 minutes before sunset"));
});
Deno.test("327: sunset difference over an hour", () => {
  assert(fishingHoursLine([{ from: "07:30", to: "17:10" }], "15:56").includes("1 h 14 min after sunset"));
});
Deno.test("327: fishing ends exactly at sunset", () => {
  assert(fishingHoursLine([{ from: "07:30", to: "15:56" }], "15:56").includes("ends at sunset"));
});
Deno.test("327: no sunset gives only plan hours", () => {
  assertEquals(fishingHoursLine([{ from: "07:30", to: "16:38" }], undefined), "Fishing hours (from the plan): 07:30 to 16:38.");
});
Deno.test("327: empty or unreadable plan gives no hours", () => {
  assertEquals(fishingHoursLine([], "15:56"), "");
  assertEquals(fishingHoursLine([{ from: "unknown", to: "16:38" }], "15:56"), "");
});
Deno.test("327: Grafham block supplies calculated hours and prompt forbids time arithmetic", () => {
  const block = adviceBlock(fixture, "2026-12-13");
  assert(block.includes("Fishing hours (from the plan): 07:21 to 16:30; fishing ends 42 minutes after sunset (15:48)."));
  const prompt = buildSystemPrompt({ kind: "advice", advice: fixture, date: "2026-12-13" });
  assert(prompt.includes("never work out yourself whether a time is before or after sunset"));
  assert(!prompt.includes("Never give sunset as the end of fishing unless the plan does."));
});
Deno.test("327: closed water skips fishing hours even with a leftover plan", () => {
  assert(!adviceBlock({ ...fixture, season_status: { open: false } }, "2026-12-13").includes("Fishing hours (from the plan):"));
});

for (const question of ["is grafham open on thursday and until what time", "what are the hours tomorrow", "how late can I fish", "what time does it close"]) {
  Deno.test(`326: hours question detected: ${question}`, () => assertEquals(isHoursQuestion(question), true));
}
for (const question of ["what flies for thursday", "where should I fish", "best line for the morning"]) {
  Deno.test(`326: not an hours question: ${question}`, () => assertEquals(isHoursQuestion(question), false));
}

Deno.test("328: hours questions have no rule path and responses never request access", async () => {
  const code = await Deno.readTextFile(new URL("./index.ts", import.meta.url));
  assert(!code.includes('model: "rule"'));
  assert(!code.includes("isHoursQuestion(question)"));
  assertEquals(code.match(/needs_access: needsAccess/g)?.length, 2);
  const assignments = [...code.matchAll(/(?:let )?needsAccess = ([^;]+);/g)];
  assertEquals(assignments.length, 3);
  for (const [, expression] of assignments) {
    const run = new Function("parsed", "advice", "access", `return ${expression};`);
    for (const access of [null, "boat", "bank"]) assertEquals(run({ needs_access: true }, { boats: true }, access), false);
  }
  assert(!code.includes("if (needsAccess) chips = [];"));
  assertEquals(ACCESS_HOURS_QUESTION, "Will you be fishing from a boat or from the bank? Bank fishing follows the plan's hours, but boat times are set by the fishery for the day.");
});

Deno.test("a dated question's prompt holds the plan windows and the rules line, and no old fly table", () => {
  const advice = { ...fixture, rules_line: "Fly only. Barbless hooks. Two-fish limit." };
  const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-13" });
  for (const row of fixture.tactical_plan) {
    assert(prompt.includes(`${row.from} - ${row.to}`), `window ${row.from} - ${row.to}`);
  }
  assert(prompt.includes("Fishery rules: Fly only. Barbless hooks. Two-fish limit."));
  assert(prompt.includes("Date: Sunday 13 December 2026"));
  assert(!prompt.includes("2026-12-13"));
  assert(prompt.includes("wind up to 13 mph from W"));
  assert(prompt.includes("sunrise 08:02, sunset 15:48"));
  assert(prompt.includes("Booby"));
  assert(!prompt.includes("wt_monthly_fly_advice"));
  assert(!prompt.includes("GROUND TRUTH"));
});

Deno.test("a closed water's prompt starts with the closure and holds no plan", () => {
  const closed = {
    venue: { venue_id: "X", name: "River Example" }, date: "2026-12-13", plan_kind: "river_chalk",
    season_status: { open: false, reopens: "2027-03-22" }, plan_message: "Closed until 22 March.",
    tactical_plan: [], venue_flies: [], fly_recommendations: [], rules_line: "Dry fly and upstream nymph only.",
  };
  const prompt = buildSystemPrompt({ kind: "advice", advice: closed, date: "2026-12-13" });
  assert(prompt.startsWith("CLOSED: River Example is closed to fishing on Sunday 13 December 2026. Closed until 22 March."));
  assert(prompt.includes("suggest nothing to fish there"));
  assert(!adviceBlock(closed, "2026-12-13").includes("Tactical plan:"));
});

Deno.test("a date outside yesterday to 16 days ahead is refused; no date is today in London", () => {
  assertEquals(checkDate("2026-12-31", NOW).ok, false); // 20 days ahead
  assertEquals(checkDate("2026-12-09", NOW).ok, false);
  assertEquals(checkDate("13/12/2026", NOW).ok, false);
  assertEquals(checkDate("2026-12-27", NOW), { ok: true, date: "2026-12-27" });
  assertEquals(checkDate("2026-12-10", NOW), { ok: true, date: "2026-12-10" });
  assertEquals(checkDate(undefined, NOW), { ok: true, date: "2026-12-11" });
  assertEquals(londonToday(new Date("2026-06-30T23:30:00Z")), "2026-07-01");
});

Deno.test("the date line given to Claude is written out, never ISO", () => {
  assert(/^Date: [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+ \d{4}/.test(dateLine("2026-12-20")));
  assertEquals(dateLine("2026-12-20"), "Date: Sunday 20 December 2026");
  assertEquals(dateLine("2026-06-01"), "Date: Monday 1 June 2026");
  assert(buildSystemPrompt({ kind: "none" }).includes("never as 2026-12-20"));
});

Deno.test("323: tomorrow is relative to today, not the advice day", () => {
  assertEquals(dateLine("2026-12-30", "2026-12-29"), "Date: Wednesday 30 December 2026 (tomorrow; today is Tuesday 29 December 2026)");
});

Deno.test("323: the advice day can be today", () => {
  assert(dateLine("2026-12-29", "2026-12-29").includes("(today; today is Tuesday 29 December 2026)"));
});

Deno.test("323: the advice day can cross into next year", () => {
  assert(dateLine("2027-01-03", "2026-12-29").includes("(in 5 days;"));
});

Deno.test("323: the advice day can be yesterday", () => {
  assert(dateLine("2026-12-28", "2026-12-29").includes("(yesterday;"));
});

Deno.test("323: the system prompt includes today and forbids counting from the advice day", () => {
  const prompt = buildSystemPrompt({ kind: "advice", advice: fixture, date: "2026-12-30", today: "2026-12-29" });
  assert(prompt.includes("(tomorrow; today is Tuesday 29 December 2026)"));
  assert(prompt.includes('The date line says which day the angler is asking about and how it stands to today. When the angler says "today", "tomorrow" or a weekday, it means the day on that line: never count from it.'));
});

Deno.test("328: known boats without access give bank then boat advice together", () => {
  const advice = { ...fixture, boats: true };
  const block = adviceBlock(advice, "2026-12-30");
  assert(block.includes("Boats: available on this water."));
  assert(block.includes("Fishing from: not said"));
  const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-30" });
  assert(prompt.includes("give both in the narrative, the bank first"));
  assert(prompt.includes('"From the bank: ..." then "From a boat: ..."'));
  assert(prompt.includes("turn its bank places into drifts"));
  assert(prompt.includes("never invent them"));
  assert(prompt.includes("Up to 6 sentences when giving both."));
  assert(prompt.includes("Questions only about flies, knots, rules, the season or the weather are answered once, as usual."));
  assert(!prompt.includes("do not answer it yet"));
  assert(!prompt.includes("needs_access"));
});
Deno.test("324: boat choice answers for that access only", () => {
  const advice = { ...fixture, boats: true };
  const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-30", access: "boat" });
  assert(adviceBlock(advice, "2026-12-30", undefined, "boat").includes("Fishing from: a boat"));
  assert(prompt.includes("turn its bank places into drifts"));
  assert(prompt.includes("Use the plan's depths, lines and flies"));
  assert(prompt.includes("check the boat times for the day"));
  assert(prompt.includes("never invent them"));
  assert(!prompt.includes("give both"));
});
Deno.test("324: bank choice answers for that access only", () => {
  const prompt = buildSystemPrompt({ kind: "advice", advice: { ...fixture, boats: true }, date: "2026-12-30", access: "bank" });
  assert(prompt.includes("Fishing from: the bank"));
  assert(prompt.includes("answer for the bank only"));
  assert(!prompt.includes("give both"));
});
Deno.test("324: bank-only waters never ask", () => {
  const advice = { ...fixture, boats: false };
  assert(adviceBlock(advice, "2026-12-30").includes("Boats: none (bank only)."));
  const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-30" });
  for (const rule of ["give both", "turn its bank places into drifts", "answer for the bank only"]) assert(!prompt.includes(rule));
});
Deno.test("324: unknown boat availability never asks", () => {
  for (const boats of [undefined, null]) {
    const advice = { ...fixture, boats };
    assert(!adviceBlock(advice, "2026-12-30").includes("Boats:"));
    const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-30" });
    for (const rule of ["give both", "turn its bank places into drifts", "answer for the bank only"]) assert(!prompt.includes(rule));
  }
});
Deno.test("324: every advice prompt uses plan windows, not sunset, for fishing hours", () => {
  for (const boats of [true, false, undefined]) {
    const prompt = buildSystemPrompt({ kind: "advice", advice: { ...fixture, boats }, date: "2026-12-30" });
    assert(prompt.includes('When fishing begins and ends comes from the "Fishing hours" line only.'));
    assert(prompt.includes("never give sunset as the end of fishing."));
  }
});

Deno.test("333 closure and migratory status preserve the card message", () => {
  const base = { ...fixture, tactical_plan: [], plan_message: "Salmon season is open; trout advice unavailable." };
  const prompt = adviceBlock({ ...base, season_status: "migratory_only" }, "2027-02-10");
  assert(prompt.includes("TROUT PLAN UNAVAILABLE: Salmon season is open"));
  assert(!prompt.includes("is closed to fishing"));
  assert(adviceBlock({ ...base, season_status: "closed" }, "2027-02-10").includes("CLOSED:"));
});
