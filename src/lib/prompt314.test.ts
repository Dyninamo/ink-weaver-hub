// Prompt 314: no advice caches, sea-level pressure, dates written out for the Ghillie.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { advicePressure, classifyPressure } from "../../supabase/functions/get-venue-advice/pressure";
import { dateLine } from "../../supabase/functions/ask-ghillie/logic";

const fn = (p: string) => readFileSync(`supabase/functions/${p}`, "utf8");
// comments out, so a note about the removed cache does not count as a use
const code = (p: string) => fn(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");

describe("314 sea-level pressure", () => {
  it("a day with 1012 at sea level and 966 at the venue's height shows 1012, medium", () => {
    const day = { pressure_msl_hpa: 1012, pressure_surface_hpa: 966 };
    expect(advicePressure(day)).toEqual({ pressure_hpa: 1012, band: "medium" });
    expect(classifyPressure(966)).toBe("low"); // what the old figure gave
  });
  it("a day without pressure gives none", () => {
    expect(advicePressure({ pressure_msl_hpa: null })).toBeNull();
  });
  it("get-venue-advice reads sea-level pressure on both weather paths", () => {
    const src = code("get-venue-advice/index.ts");
    expect(src).not.toContain("pressure_surface_hpa");
    expect(src).not.toContain("surface_pressure_mean");
    expect(src).toContain("pressure_msl_mean");
    expect(src).toContain("advicePressure(day)");
  });
});

describe("314 no advice caches", () => {
  it("get-venue-advice does not touch query_cache and still counts every build", () => {
    const src = code("get-venue-advice/index.ts");
    expect(src).not.toContain("query_cache");
    expect(src).not.toContain("cacheKey");
    expect(src).not.toContain("keySuffix");
    const quotaCall = src.match(/consumeAiQuota\(sb, auth.user.id, testCaller \?[^\n]+?\)/)?.[0];
    expect(quotaCall).toBeDefined();
    const quota = new Function("consumeAiQuota", "sb", "auth", "testCaller", "BUILD_DAILY_CAP", `return ${quotaCall}`);
    for (const testCaller of [false, true]) {
      const args = quota((...values: unknown[]) => values, {}, { user: { id: "uid" } }, testCaller, 200);
      expect(args.slice(1)).toEqual(["uid", testCaller ? "get-venue-advice-test" : "get-venue-advice-build", testCaller ? 20000 : 200]);
    }
    expect(src).toContain("'get-venue-advice', 20");
  });
  it("ask-ghillie never reads cached_until and writes it as NULL", () => {
    const src = code("ask-ghillie/index.ts");
    expect(src.match(/cached_until/g)).toHaveLength(1);
    expect(src).toContain("cached_until: null");
    expect(src).not.toContain("findCacheHit");
    expect(src).not.toContain("cached: true");
    expect(code("ask-ghillie/logic.ts")).not.toContain("findCacheHit");
  });
});

describe("314 the date the Ghillie is given", () => {
  it("is written out", () => {
    expect(dateLine("2026-12-20")).toMatch(/^Date: [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+ \d{4}/);
    expect(dateLine("2026-12-20")).toBe("Date: Sunday 20 December 2026");
  });
  it("is what ask-ghillie sends, with the rule against ISO dates", () => {
    expect(code("ask-ghillie/index.ts")).toContain("const today = londonToday(new Date())");
    expect(code("ask-ghillie/index.ts")).toContain("ctxLines.push(dateLine(date, today))");
    expect(fn("ask-ghillie/logic.ts")).toContain("never as 2026-12-20");
  });
});
