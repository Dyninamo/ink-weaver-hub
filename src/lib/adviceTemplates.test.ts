import { describe, expect, it } from "vitest";
import {
  buildReadText, buildTacticalPlan, filterFliesForMonth, resolveArchetype, seasonBucket,
  waterKindFor, type FlyEntry,
} from "../../supabase/functions/_shared/advice_templates";

// Prompt 262: the shared advice templates behind get-venue-advice.
describe("advice templates (prompt 262)", () => {
  const day = { temp_max_c: 9, temp_avg_c: 6, wind_max_mph: 17.4, wind_direction: 225, cloud_pct: 80, precip_mm: 6 };

  it("never mentions air pressure in the read of the day", () => {
    for (let month = 1; month <= 12; month++) {
      expect(buildReadText(day, month).toLowerCase()).not.toContain("pressure");
    }
  });
  it("says nothing about a figure that is missing", () => {
    const text = buildReadText({ temp_avg_c: 6 }, 12);
    expect(text).toBe("Cold-water conditions. Grayling focus on rivers, slow-retrieve tactics on stillwaters.");
  });
  it("words wind in whole mph with its compass direction", () => {
    expect(buildReadText(day, 12)).toContain("Strong wind up to 17 mph from the SW");
  });
  it("maps months to the five plan seasons", () => {
    expect([12, 1, 2].map(seasonBucket)).toEqual(["winter", "winter", "winter"]);
    expect([3, 4].map(seasonBucket)).toEqual(["early_spring", "early_spring"]);
    expect(seasonBucket(5)).toBe("late_spring");
    expect([6, 7, 8].map(seasonBucket)).toEqual(["summer", "summer", "summer"]);
    expect([9, 10, 11].map(seasonBucket)).toEqual(["autumn", "autumn", "autumn"]);
  });
  it("drops a slice archetype that is empty, unknown or contradicts the water type", () => {
    expect(resolveArchetype("large_reservoir", 2)).toBe("large_reservoir");
    expect(resolveArchetype("", 4)).toBe("chalk_stream");
    expect(resolveArchetype("nonsense", 7)).toBe("hill_loch");
    expect(resolveArchetype("spate", 2)).toBe("large_reservoir"); // river archetype on a stillwater
    expect(resolveArchetype(null, null)).toBe("medium_fishery");
    expect(waterKindFor("large_reservoir")).toBe("stillwater_large");
    expect(waterKindFor("limestone")).toBe("river_chalk");
  });
  it("orders plan rows by slot, drops n/a rows and fills the forecast placeholders", () => {
    const row = (slot: number, label: string) => ({ slot, label, rig: "r", flies: "f", where_text: "{cardinal} shore, {wind_max} mph, {cloud}%", why: "w" });
    const plan = buildTacticalPlan(day, [row(2, "Late"), row(1, "n/a"), row(0, "Early")]);
    expect(plan.map((r) => r.label)).toEqual(["Early", "Late"]);
    expect(plan[0].where).toBe("SW shore, 17 mph, 80%");
    expect(buildTacticalPlan({}, [row(0, "Early")])[0].where).toBe("prevailing shore, ? mph, ?%");
  });
  it("puts hatch-month and strong all-season flies first, never off-type ones, up to the cap", () => {
    const fly = (n: string, r: string, su: string, hm: number[], cm: number): FlyEntry => ({ n, s: 1, o: 1, r, su, hm, cm });
    const flies = [
      fly("Filler", "WEAK", "regular", [], 0),
      fly("OffType", "OFF-TYPE", "regular", [12], 9),
      fly("Occasional", "STRONG", "occasional", [12], 9),
      fly("Hatch", "WEAK", "regular", [12], 0),
      fly("Strong", "STRONG", "regular", [], 3),
    ];
    expect(filterFliesForMonth(flies, 12).map((f) => f.n)).toEqual(["Hatch", "Strong", "Filler"]);
    expect(filterFliesForMonth(flies, 12, 2).map((f) => f.n)).toEqual(["Hatch", "Strong"]);
  });
});
