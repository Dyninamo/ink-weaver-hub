import { describe, expect, it } from "vitest";
import { adviceBandOf, gaugeBand } from "../../supabase/functions/get-river-conditions/bands";
const row = { parameter: "flow_m3s", p25: 1, p75: 2, p90: 3, p97: 4 };
describe("gauge bands", () => {
  it.each([[1, "low"], [1.5, "normal"], [3, "up"], [4, "high"], [4.1, "spate"]] as const)("flow %s is %s", (flow, band) => {
    expect(gaugeBand(row, 99, flow, false)).toBe(band);
  });
  it("caps chalk at high", () => expect(gaugeBand(row, null, 4.1, true)).toBe("high"));
  it("requires the parameter reading", () => expect(gaugeBand(row, 4, null, false)).toBeNull());
  it("requires every percentile", () => expect(gaugeBand({ ...row, p97: null }, null, 4, false)).toBeNull());
  it("falls back without a row", () => expect(gaugeBand(null, 4, 4, false)).toBeNull());
  it("level bands read level, not flow", () => expect(gaugeBand({ ...row, parameter: "level_m" }, 1.5, 99, false)).toBe("normal"));
  it("up uses normal advice", () => expect(adviceBandOf("up")).toBe("normal"));
  it("spate uses high advice", () => expect(adviceBandOf("spate")).toBe("high"));
});
