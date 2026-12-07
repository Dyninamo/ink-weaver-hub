/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Exercise the function's own classifyWind without importing Deno's server entrypoint.
const source = readFileSync("supabase/functions/get-venue-advice/index.ts", "utf8");
const start = source.indexOf("function classifyWind(");
const end = source.indexOf("\n}", start) + 2;
if (start < 0) throw new Error("classifyWind not found");
const compiled = ts.transpileModule(`${source.slice(start, end)}\nreturn classifyWind;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const classifyWind = new Function(compiled)() as (ms: number) => string;

// Prompt 259: daily mean wind in m/s. Calm < 2, Light 2–5, Moderate 5–8, Strong ≥ 8.
describe("venue advice wind bands (m/s)", () => {
  it("is calm below 2 m/s", () => {
    expect(classifyWind(0)).toBe("calm");
    expect(classifyWind(1.9)).toBe("calm");
  });
  it("is light from 2 up to 5 m/s", () => {
    expect(classifyWind(2)).toBe("light");
    expect(classifyWind(4.9)).toBe("light");
  });
  it("is moderate from 5 up to 8 m/s", () => {
    expect(classifyWind(5)).toBe("moderate");
    expect(classifyWind(7.9)).toBe("moderate");
  });
  it("is strong at 8 m/s and above", () => {
    expect(classifyWind(8)).toBe("strong");
    expect(classifyWind(20)).toBe("strong");
  });
});
