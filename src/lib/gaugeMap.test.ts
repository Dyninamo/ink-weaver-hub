import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { gaugePlan, noReadingReason, resolveVenueByName, keepMappedRow, isAutoMatch, type GaugePlan, type NamedVenueRow } from "../../supabase/functions/get-river-conditions/mapping";

const source = readFileSync("supabase/functions/get-river-conditions/index.ts", "utf8");

describe("321 master gauge decisions", () => {
  it("mapped uses only the chosen station", () => expect(gaugePlan({ status: "mapped", station_id: "EA-1" })).toEqual({ kind: "only", station_id: "EA-1" }));
  it("none is explicit, not a legacy search", () => expect(gaugePlan({ status: "none", station_id: null })).toEqual({ kind: "none" }));
  it.each([{ status: "review" }, { status: "mapped", station_id: null }, null, undefined])("review, absent and bad rows use legacy: %j", row => expect(gaugePlan(row)).toEqual({ kind: "legacy" }));
  it.each([false, true])("a silent mapped station is unreachable, even without a fetch error: %s", errored => expect(noReadingReason({ kind: "only", station_id: "EA-1" }, errored)).toBe("gauge_unreachable"));
  it("keeps legacy no-reading reasons", () => { expect(noReadingReason({ kind: "legacy" }, false)).toBe("no_gauge"); expect(noReadingReason({ kind: "legacy" }, true)).toBe("gauge_unreachable"); });
});

describe("321 exact-name venue resolution", () => {
  const a: NamedVenueRow = { venue_id: "A", lifecycle: "active", latitude: 51.06, longitude: -1.31 };
  const b: NamedVenueRow = { venue_id: "B", lifecycle: "active", latitude: 52.0, longitude: -1.0 };
  const resolve = (rows: NamedVenueRow[] | null) => resolveVenueByName(rows, 51.061, -1.311);
  it("chooses the only listed match within 2 km", () => expect(resolve([a, b])).toEqual(a));
  it("chooses a sole listed venue even when it is farther away", () => expect(resolve([b])).toEqual(b));
  it("refuses two matches that are both far away", () => expect(resolve([{ ...a, latitude: 51.51 }, { ...b, latitude: 51.51 }])).toBeNull());
  it("refuses ambiguous near matches", () => expect(resolve([a, { ...a, venue_id: "B" }])).toBeNull());
  it("does not resolve a provisional water", () => expect(resolve([{ ...a, venue_id: "UR-X", lifecycle: "provisional" }])).toBeNull());
  it("an empty list means no venue", () => expect(resolve([])).toBeNull());
  it("null rows mean no venue", () => expect(resolve(null)).toBeNull());
  it("treats a null lifecycle as listed", () => expect(resolve([{ ...a, lifecycle: null }])?.venue_id).toBe("A"));
});

// Like the reading-date tests: exercise the deployed candidate block without starting Deno.
const start = source.indexOf('    if (plan.kind === "only") {');
const end = source.indexOf("    // 1c. Try candidates in order", start);
if (start < 0 || end < 0) throw new Error("Gauge candidate block not found");
const compiled = ts.transpileModule(source.slice(start, end) + "\nreturn candidates;", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const candidateBlock = new Function("plan", "registry", "rankedUnique", "mapped", "lat", "lon", "candidates", "dKm", "keepMappedRow", "isAutoMatch", "MAX_DISTANCE_KM", "MAX_CANDIDATES", "gaugeKey", "river_hint", "corsHeaders", compiled);
function candidates(plan: GaugePlan, registry: Record<string, unknown>[], mapped = { station_id: "OLD", distance_km: 1, match_type: "mapped" }) {
  return candidateBlock(plan, registry, registry, mapped, 51.061, -1.311, [], () => 0.6, keepMappedRow, isAutoMatch, 30, 3, (row: any) => row.station_id, "Test", {});
}
describe("321 handler candidates and source contracts", () => {
  const nearby = [{ station_id: "EA-OTHER", source: "EA", river_name: "Other river", latitude: 51.06, longitude: -1.31, _dist: 0.1 }];
  it("mapped never adds a nearby or old-name fallback, even outside the registry box", () => expect(candidates({ kind: "only", station_id: "EA-1" }, nearby)).toEqual([{ station_id: "EA-1", distance_km: 0, match_type: "venue_gauge", persist: false }]));
  it("mapped uses the chosen registry row, not the nearer other river", () => {
    const rows = [...nearby, { ...nearby[0], station_id: "EA-1" }];
    expect(candidates({ kind: "only", station_id: "EA-1" }, rows)).toEqual([{ station_id: "EA-1", distance_km: 0.6, match_type: "venue_gauge", persist: false }]);
  });
  it("legacy retains old-name mapping and fallback selection", () => expect(candidates({ kind: "legacy" }, nearby).map((row: any) => row.station_id)).toEqual(["OLD", "EA-OTHER"]));
  it("none exits before the registry and precipitation reads", () => {
    const start = source.indexOf('    if (plan.kind === "none") {');
    const end = source.indexOf("    // 1a. Existing mapping", start);
    const compiled = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const response = new Function("plan", "corsHeaders", compiled)({kind:"none"},{});
    expect(response).toBeInstanceOf(Response);
    expect(start).toBeLessThan(source.indexOf('.from("station_registry")', start));
  });
  it("none response explicitly marks master as the source", async () => {
    const start = source.indexOf('    if (plan.kind === "none") {');
    const end = source.indexOf("    // 1a. Existing mapping", start);
    const compiled = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const response = new Function("plan", "corsHeaders", compiled)({kind:"none"},{});
    expect(await response.json()).toEqual({river_conditions:null, unavailable_reason:"no_gauge", gauge_source:"venue_gauge"});
  });
  it("reads the master map, cannot store discovered mappings, and preserves auth first", () => {
    expect(source).toContain('from("venue_gauge")');
    expect(source).not.toContain("mayPersistMapping");
    expect(source).not.toMatch(/\.from\("venue_station_map"\)[\s\S]*?\.upsert\(/);
    expect(source.indexOf("await requireUser(req, corsHeaders)")).toBeLessThan(source.indexOf("const body ="));
    expect(source).toContain('eq("venue_id", venueId)');
  });
});
