/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Exercise the function's own isPracticeVenue without importing Deno's server entrypoint.
const source = readFileSync("supabase/functions/compute-session-summary/index.ts", "utf8");
const start = source.indexOf("function isPracticeVenue(");
const end = source.indexOf("\n}", start) + 2;
if (start < 0) throw new Error("isPracticeVenue not found");
const compiled = ts.transpileModule(`${source.slice(start, end)}\nreturn isPracticeVenue;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const isPracticeVenue = new Function(compiled)() as (name: string | null | undefined) => boolean;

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
    expect(source).not.toContain("home_venue_id");
  });
});
