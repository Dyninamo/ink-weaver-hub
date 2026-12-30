import { describe, expect, it } from "vitest";
import { buildReadText, resolveArchetype, waterKindFor } from "../../supabase/functions/_shared/advice_templates";
import { buildPlanDoc, closedUntilText, hasMeta, parseFacts, seasonStatus } from "../../supabase/functions/_shared/plan_venue";
import { dayPlan } from "../../supabase/functions/_shared/plan_engine";

// Prompt 309: the season gate, the venue's facts and the eight-bucket read of the day.
describe("season gate (prompt 309)", () => {
  const seasons = { brown_trout: ["03-25", "09-30"], grayling: ["06-16", "03-14"] } as Record<string, [string, string]>;
  it("is open when the date is inside any trout or grayling season", () => {
    expect(seasonStatus(seasons, "2027-03-10")).toEqual({ open: true, reopens: null, migratory: [], migratory_open: [] }); // grayling
    expect(seasonStatus(seasons, "2027-05-01")).toEqual({ open: true, reopens: null, migratory: [], migratory_open: [] }); // trout
  });
  it("is closed between seasons and names the earliest start after the date", () => {
    expect(seasonStatus(seasons, "2027-03-20")).toEqual({ open: false, reopens: "03-25", migratory: [], migratory_open: [] });
    expect(seasonStatus({ brown_trout: ["03-15", "10-06"] }, "2027-12-11")).toEqual({ open: false, reopens: "03-15", migratory: [], migratory_open: [] });
    expect(closedUntilText("03-15")).toBe("Closed until 15 March");
  });
  it("is open when no season is known, and ignores salmon", () => {
    expect(seasonStatus(null, "2027-01-01").open).toBe(true);
    expect(seasonStatus({ salmon: ["02-01", "10-31"] }, "2027-12-01").open).toBe(true);
  });
});

describe("venue facts (prompt 309)", () => {
  it("parses JSON text and keeps unknown as null", () => {
    const f = parseFacts({ kind: "river_chalk", latitude: 51.1, longitude: -1.5, opens: '["09:30"]', closes: null,
      species: '["brown_trout","grayling"]', seasons: '{"brown_trout":["04-15","10-15"]}', method_bans: "not json",
      single_fly: 1, boats: 0 }, { latitude: 50, longitude: 0 });
    expect(f).toMatchObject({ kind: "river_chalk", lat: 51.1, lon: -1.5, opens: ["09:30"], closes: null,
      species: ["brown_trout", "grayling"], seasons: { brown_trout: ["04-15", "10-15"] }, method_bans: null, single_fly: 1 });
  });
  it("uses the venue's own position when there is no facts row", () => {
    expect(parseFacts(null, { latitude: 52.3, longitude: -0.3 })).toMatchObject({ kind: null, lat: 52.3, lon: -0.3, seasons: null });
  });
  it("builds a plan from table rows that carry meta, and sees old rows as old", () => {
    const row = (slot: number, label: string, from: string, to: string) => ({ water_kind: "stillwater_small", season: "winter", slot,
      label, rig: "r", flies: "Buzzer", where_text: "w", why: "y", meta: JSON.stringify({ window: { from, to }, flies: ["Buzzer"] }) });
    const rows = [row(1, "Midday", "solar_noon-60", "solar_noon+90"), row(0, "Morning", "open", "solar_noon-60")];
    expect(hasMeta(rows)).toBe(true);
    expect(hasMeta([{ ...rows[0], meta: null }])).toBe(false);
    const plan = dayPlan(buildPlanDoc(rows), { lat: 52.3, lon: -0.3, kind: "stillwater_small" }, "2027-01-16");
    expect(plan.season).toBe("winter");
    expect(plan.rows.map((r) => r.label.split("\n")[1])).toEqual(["Morning", "Midday"]);
    expect(plan.rows[0].from).toBe("08:00"); // the kind's assumed opening time
    expect(plan.rows[0].notes).toContain("check opening hours");
  });
});

describe("read of the day and kinds (prompt 309)", () => {
  it("says the grayling sentence only where grayling are held", () => {
    expect(buildReadText({}, 11, { eight: true })).toBe("Cold-water conditions. Slow-retrieve tactics on stillwaters.");
    expect(buildReadText({}, 11, { eight: true, grayling: true })).toContain("Grayling focus on rivers");
  });
  it("uses the eight buckets", () => {
    const d = { temp_max_c: 20, temp_avg_c: 14 };
    expect(buildReadText(d, 6, { eight: true })).toContain("Early summer");
    expect(buildReadText(d, 9, { eight: true })).toContain("Early autumn");
    expect(buildReadText(d, 10, { eight: true })).toContain("Autumn conditions");
    expect(buildReadText(d, 6)).toContain("Peak dry-fly"); // the old path is unchanged
  });
  it("maps the three new archetypes", () => {
    expect(waterKindFor("stocked_loch")).toBe("stillwater_stocked_loch");
    expect(waterKindFor("upland_reservoir")).toBe("stillwater_upland");
    expect(waterKindFor("small_stream")).toBe("river_small_stream");
    expect(resolveArchetype("small_stream", 3)).toBe("small_stream");
    expect(resolveArchetype("small_stream", 1)).toBe("medium_fishery"); // a river kind on a stillwater
  });
});
