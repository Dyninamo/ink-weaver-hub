// 312. Run: deno test --allow-read supabase/functions/ask-ghillie/logic.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { adviceBlock, buildSystemPrompt, checkDate, findCacheHit, londonToday } from "./logic.ts";

const fixture = JSON.parse(
  await Deno.readTextFile(new URL("../../../src/lib/shared/fixtures/get_venue_advice_grafham_20261213.json", import.meta.url)),
);
const NOW = new Date("2026-12-11T15:00:00Z");

Deno.test("a dated question's prompt holds the plan windows and the rules line, and no old fly table", () => {
  const advice = { ...fixture, rules_line: "Fly only. Barbless hooks. Two-fish limit." };
  const prompt = buildSystemPrompt({ kind: "advice", advice, date: "2026-12-13" });
  for (const row of fixture.tactical_plan) {
    assert(prompt.includes(`${row.from} - ${row.to}`), `window ${row.from} - ${row.to}`);
  }
  assert(prompt.includes("Fishery rules: Fly only. Barbless hooks. Two-fish limit."));
  assert(prompt.includes("Date: 2026-12-13"));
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
  assert(prompt.startsWith("CLOSED: River Example is closed to fishing on 2026-12-13. Closed until 22 March."));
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

Deno.test("the cache matches the same question only on the same date", () => {
  const rows = [
    { query_id: "old", question: "What flies?", target_date: null },
    { query_id: "sat", question: " what flies? ", target_date: "2026-12-12" },
  ];
  assertEquals(findCacheHit(rows, "What flies?", "2026-12-12")?.query_id, "sat");
  assertEquals(findCacheHit(rows, "What flies?", "2026-12-13"), null);
  assertEquals(findCacheHit(rows, "What line?", "2026-12-12"), null);
});
