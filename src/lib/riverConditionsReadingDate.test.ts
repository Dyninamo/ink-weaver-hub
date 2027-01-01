/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Exercise the actual response builder without importing Deno's server entrypoint.
const source = readFileSync("supabase/functions/get-river-conditions/index.ts", "utf8");
const start = source.indexOf("    const out: Json = {");
const end = source.indexOf("    return new Response(", start);
if (start < 0 || end < 0) throw new Error("River response builder not found");
const compiled = ts.transpileModule(`${source.slice(start, end)}return JSON.parse(JSON.stringify(out));`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const build = new Function("chosen", "precip", "projected", "label", "advice", "trendOf", "RIVER_MOVE_V13", "movement", "driverMove", compiled);

function response(level?: { latest_value: number; latest_date: string | null; latest_time?: string }, flow?: { latest_value: number; latest_date: string | null; latest_time?: string }) {
  return build(
    { reg: { station_name: "Gauge", river_name: "River", source: "EA" }, dist: 0.62, feed: "ea_hydrology", level, flow },
    {}, "steady", "conditions", "advice", () => "steady", true, () => ({trend:"steady"}), null,
  );
}

describe("river reading dates", () => {
  it("preserves each parameter's latest instantaneous reading time", () => {
    const result = response(
      {latest_value:1.1, latest_date:"2027-01-01", latest_time:"2027-01-01T08:00"},
      {latest_value:10, latest_date:"2027-01-01", latest_time:"2027-01-01T07:45"},
    );
    expect(result.level.latest_time).toBe("2027-01-01T08:00");
    expect(result.flow.latest_time).toBe("2027-01-01T07:45");
  });
  it("returns the level reading's YYYY-MM-DD date unchanged", () => {
    expect(response({ latest_value: 0.339, latest_date: "2026-12-02" }).level.latest_date).toBe("2026-12-02");
  });

  it("returns each parameter's own date, rather than the request date", () => {
    const result = response(
      { latest_value: 0.339, latest_date: "2026-12-02" },
      { latest_value: 1.2, latest_date: "2026-12-03" },
    );
    expect(result.flow.latest_date).toBe("2026-12-03");
    expect(result.level.latest_date).toBe("2026-12-02");
  });

  it("preserves an unknown reading date and omits a missing parameter", () => {
    const result = response({ latest_value: 0.339, latest_date: null });
    expect(result.level.latest_date).toBeNull();
    expect(result).not.toHaveProperty("flow");
  });
});