/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// 278: the rule lives in the shared summary writer that both functions call.
import { isPracticeVenue } from "../../supabase/functions/_shared/session_summary_write";

describe("269: practice (Home) sessions count toward no venue", () => {
  it("treats Home, in any case or spacing, as practice", () => {
    for (const n of ["Home", " home ", "HOME", "Home (practice / no real venue)", "__home__", "__HOME__stillwater"]) {
      expect(isPracticeVenue(n)).toBe(true);
    }
  });

  it("leaves real venues alone, including ones that start with Home", () => {
    for (const n of ["Grafham Water", "Homersfield Lake", "Home Farm Fishery", "", null, undefined]) {
      expect(isPracticeVenue(n)).toBe(false);
    }
  });

  it("no longer falls back to the angler's home water", () => {
    for (const f of ["compute-session-summary/index.ts", "batch-recompute/index.ts", "_shared/session_summary_write.ts"]) {
      expect(readFileSync(`supabase/functions/${f}`, "utf8")).not.toContain("home_venue_id");
    }
  });
});
