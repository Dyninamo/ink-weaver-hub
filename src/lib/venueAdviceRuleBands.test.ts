/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Exercise the function's own band helpers without importing Deno's server entrypoint.
const source = readFileSync("supabase/functions/get-venue-advice/index.ts", "utf8");
function load<T>(name: string): T {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} not found`);
  const end = source.indexOf("\n}", start) + 2;
  const compiled = ts.transpileModule(`${source.slice(start, end)}\nreturn ${name};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(compiled)() as T;
}
const ruleTemp = load<(t: number) => string>("ruleTemp");
const ruleRain = load<(mm: number) => string>("ruleRain");
const ruleWaterTemp = load<(c: number | null) => string | null>("ruleWaterTemp");
const ruleLight = load<(p: number | null) => string | null>("ruleLight");
const riverState = load<(precip: number[], month: number) => string | null>("riverState");

// Prompt 261: the master's bands, each low <= value < high.
describe("venue advice rule bands (prompt 261)", () => {
  it("bands air temperature at 6 / 12 / 16 °C", () => {
    expect(ruleTemp(5.9)).toBe("cold");
    expect(ruleTemp(6)).toBe("cool");
    expect(ruleTemp(7)).toBe("cool");
    expect(ruleTemp(11.9)).toBe("cool");
    expect(ruleTemp(12)).toBe("mild");
    expect(ruleTemp(15.9)).toBe("mild");
    expect(ruleTemp(16)).toBe("warm");
    expect(ruleTemp(30)).toBe("warm");
  });
  it("bands rain at 0.5 / 5 / 15 mm", () => {
    expect(ruleRain(0)).toBe("dry");
    expect(ruleRain(0.4)).toBe("dry");
    expect(ruleRain(0.5)).toBe("light rain");
    expect(ruleRain(4.9)).toBe("light rain");
    expect(ruleRain(5)).toBe("moderate rain");
    expect(ruleRain(14.9)).toBe("moderate rain");
    expect(ruleRain(15)).toBe("heavy rain");
  });
  it("bands water temperature with gaps that carry no rule", () => {
    expect(ruleWaterTemp(null)).toBeNull();
    expect(ruleWaterTemp(3.9)).toBe("cold water");
    expect(ruleWaterTemp(4)).toBeNull();
    expect(ruleWaterTemp(9.9)).toBeNull();
    expect(ruleWaterTemp(10)).toBe("optimal water");
    expect(ruleWaterTemp(15.9)).toBe("optimal water");
    expect(ruleWaterTemp(16)).toBeNull();
    expect(ruleWaterTemp(18.9)).toBeNull();
    expect(ruleWaterTemp(19)).toBe("hot water");
  });
  it("bands light as bright below 25% cloud and overcast from 75%", () => {
    expect(ruleLight(null)).toBeNull();
    expect(ruleLight(24)).toBe("bright");
    expect(ruleLight(25)).toBeNull();
    expect(ruleLight(74)).toBeNull();
    expect(ruleLight(75)).toBe("overcast");
  });
  it("calls the river high on 15 mm over the target day and the day before", () => {
    expect(riverState([0, 0, 0, 0, 0, 0, 7, 8], 12)).toBe("river high");
    expect(riverState([0, 0, 0, 0, 0, 0, 7, 7.9], 12)).toBeNull();
  });
  it("calls the river falling after 10 mm two to three days back and under 3 mm since", () => {
    expect(riverState([0, 0, 0, 0, 6, 4, 1, 1.9], 12)).toBe("river falling");
    expect(riverState([0, 0, 0, 0, 6, 4, 1, 2], 12)).toBeNull();
    expect(riverState([0, 0, 0, 0, 6, 3.9, 0, 0], 12)).toBeNull();
  });
  it("calls the river low only on a dry week in June to September", () => {
    expect(riverState([1, 0, 0, 1, 0, 1, 0, 1.9], 6)).toBe("river low");
    expect(riverState([1, 0, 0, 1, 0, 1, 0, 1.9], 9)).toBe("river low");
    expect(riverState([1, 0, 0, 1, 0, 1, 0, 1.9], 5)).toBeNull();
    expect(riverState([1, 0, 0, 1, 0, 1, 0, 1.9], 10)).toBeNull();
    expect(riverState([1, 0, 0, 1, 0, 1, 0, 2], 7)).toBeNull();
  });
});
