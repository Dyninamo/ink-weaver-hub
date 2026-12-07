/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ts from "typescript";

// Exercise the function's own helpers without importing Deno's server entrypoint.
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
const daylightHours = load<(date: string, lat: number) => number>("daylightHours");
const daylightBand = load<(h: number) => string>("daylightBand");
const windDirSector = load<(deg: number) => string>("windDirSector");

// Prompt 263: the engine's daylight and wind-direction bands.
describe("venue advice engine bands (prompt 263)", () => {
  it("bands daylight at 9 / 12 / 15 hours, low <= h < high", () => {
    expect(daylightBand(8.99)).toBe("Short");
    expect(daylightBand(9)).toBe("Medium");
    expect(daylightBand(11.99)).toBe("Medium");
    expect(daylightBand(12)).toBe("Long");
    expect(daylightBand(14.99)).toBe("Long");
    expect(daylightBand(15)).toBe("Very long");
  });
  it("gives 24 hours and 0 hours beyond the polar circle", () => {
    expect(daylightHours("2026-06-21", 80)).toBe(24);
    expect(daylightHours("2026-12-21", 80)).toBe(0);
  });
  it("puts a UK midwinter day in Short and a midsummer day in Very long", () => {
    expect(daylightBand(daylightHours("2026-12-21", 52.3))).toBe("Short");
    expect(daylightBand(daylightHours("2026-06-21", 52.3))).toBe("Very long");
  });
  it("splits wind direction into 8 sectors centred on the compass points", () => {
    expect(windDirSector(0)).toBe("N");
    expect(windDirSector(22.4)).toBe("N");
    expect(windDirSector(22.5)).toBe("NE");
    expect(windDirSector(270)).toBe("W");
    expect(windDirSector(337.5)).toBe("N");
    expect(windDirSector(359)).toBe("N");
  });
});
