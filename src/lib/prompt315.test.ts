import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { selectRules } from "../../supabase/functions/_shared/read_lines";
import { READ_LINES } from "../../supabase/functions/_shared/read_lines_data";
const source = readFileSync("supabase/functions/get-venue-advice/index.ts", "utf8");
function run(start: string, end: string, args: Record<string, unknown>, returned: string) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`Missing production block ${start}`);
  const compiled = ts.transpileModule(source.slice(a, b) + `\nreturn ${returned};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(args), compiled)(...Object.values(args));
}
describe("315 production answer rules", () => {
  const recommendation = { fly_name: "Buzzer", rank: 1 };
  const assemble = (seasonClosed: boolean) => run("    const structured = {", "    /* ── optional prose", {
    venue: { venue_id: "test", name: "Test" }, waterTypeId: 1, date: "2026-12-22", MATCH_V2: true,
    weather: null, ruleBands: null, waterTempC: null, PROSE_FACTS_V4: true, engineBands: null,
    confidenceTier: "generic", confidence: null, seasonClosed, flyRecs: [recommendation],
    relevantEffects: [{ variable: "wind" }], relevantCondAdvice: [{ condition_type: "wind" }],
    hatches: [{ species_name: "Midge" }], v3: {},
  }, "structured");
  it("closed water has no flies, weather effects, condition advice or hatches", () => {
    const result = assemble(true);
    for (const key of ["fly_recommendations", "weather_effects", "condition_advice", "hatches"]) expect(result[key]).toEqual([]);
  });
  it("open water keeps recommendations", () => expect(assemble(false).fly_recommendations).toEqual([recommendation]));
  it.each([true, false])("without a forecast no weather effects or condition advice are matched (READ_V11 %s)", (READ_V11) => {
    const result = run("    let relevantEffects =", "    // 262\n    const riverConditions", {
      weather: null, weatherEffects: [{ variable: "wind" }], condAdvice: [{ condition_type: "wind" }],
      MATCH_V2: true, ruleBands: null, READ_V11, selectRules, READ_LINES,
      day_state: { rule_bands: { wind: null } },
    }, "({ relevantEffects, relevantCondAdvice })");
    expect(result).toEqual({ relevantEffects: [], relevantCondAdvice: [] });
  });
  it.each([[0, "generic"], [1, "venue-blended"]])("%s venue reports gives %s", (n, expected) => {
    const result = run("    let confidenceTier: string", "    /* ── build fly recommendations", {
      seasonalFlies: [], confidence: null, wtFlies: [{}, {}, {}], sliceResult: { data: { advice: { n } } },
    }, "confidenceTier");
    expect(result).toBe(expected);
  });
  it("prose includes single-fly plan notes", () => {
    const prose = run("    const plan = ((data.tactical_plan", "    const venueFlies =", {
      data: { tactical_plan: [{ label: "Day", rig: "Floating", flies: "Buzzer", where: "Bank", why: "Hatch", notes: ["Single fly only"] }] }, prompt: "",
    }, "prompt");
    expect(prose).toContain("; notes Single fly only");
  });
});
