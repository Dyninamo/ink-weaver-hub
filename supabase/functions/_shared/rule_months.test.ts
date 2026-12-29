import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { appliesInMonth } from "./rule_months.ts";

Deno.test("month rules match all 11 master cases", async () => {
  const fixture = JSON.parse(await Deno.readTextFile(new URL("./rule_month_cases.json", import.meta.url)));
  assertEquals(fixture.cases.length, 11);
  for (const c of fixture.cases) {
    assertEquals(appliesInMonth(c.months, c.month), c.applies, JSON.stringify(c));
  }
  console.log("month rules: 11 / 11");
});

// Execute the deployed filtering block, without starting its HTTP handler or making live calls.
const source = await Deno.readTextFile(new URL("../get-venue-advice/index.ts", import.meta.url));
const start = source.indexOf("    const sliceMonthHatches =");
const end = source.indexOf("    // 311: no rank rows", start);
if (start < 0 || end < 0) throw new Error("Missing deployed 322 filtering block");
const filter = new Function("sliceResult", "hatchResult", "condAdviceResult", "month", "appliesInMonth",
  source.slice(start, end).replace(" as Array<{ sp?: string }>", "") + "\nreturn { hatches, condAdvice };");
const rows = [{ species_name: "Killer Shrimp" }, { species_name: "Mayfly" }];
const run = (slice: unknown, month = 12, rules: unknown[] = []) =>
  filter(slice, { data: rows }, { data: rules }, month, appliesInMonth);

Deno.test("venue hatches exclude unlisted species and match names case-insensitively", () => {
  assertEquals(run({ data: { advice: { m: { "12": { h: [{ sp: "MAYFLY" }] } } } } }).hatches, [rows[1]]);
});
Deno.test("hatches use the advice month rather than another month's slice", () => {
  assertEquals(run({ data: { advice: { m: { "01": { h: [{ sp: "Mayfly" }] }, "12": { h: [{ sp: "Killer Shrimp" }] } } } } }, 1).hatches, [rows[1]]);
});
Deno.test("missing or empty venue hatch names keep the water-type fallback", () => {
  for (const slice of [null, { data: { advice: {} } }, { data: { advice: { m: { "12": { h: [] } } } } }, { data: { advice: { m: { "12": { h: [{}] } } } } }]) {
    assertEquals(run(slice).hatches, rows);
  }
});
Deno.test("deployed condition filtering keeps winter and all-year rules, not summer", () => {
  const rules = [{ months: "4,5,6,7,8,9" }, { months: "1,2,3,10,11,12" }, { months: "" }, { months: null }];
  assertEquals(run(null, 12, rules).condAdvice, rules.slice(1));
});