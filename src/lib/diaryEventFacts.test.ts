// Prompt 267 — diary events carry the right fly, position and species.
import { describe, it, expect } from "vitest";
import { normaliseFliesOnCast, samePattern } from "@/services/diaryService";
import { usableFix, fixFields } from "@/lib/useSessionTrailRecorder";
import { SPECIES_BY_VENUE, CATCH_SPECIES, DEFAULT_CATCH_SPECIES } from "@/lib/catchSpecies";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const point = (secondsAgo: number, accuracy: number | null) => ({
  latitude: 52.3,
  longitude: -0.31,
  accuracy,
  timestamp: new Date(NOW - secondsAgo * 1000).toISOString(),
});

describe("267 Task 1 — one shape for a fly on the cast", () => {
  it("reads a cast stored as { name, size } as { pattern, size }", () => {
    expect(normaliseFliesOnCast({ point: { name: "Killer Shrimp", size: 10 } })).toEqual({
      point: { pattern: "Killer Shrimp", size: 10 },
    });
  });

  it("keeps { pattern, size } as it is and prefers pattern over name", () => {
    expect(
      normaliseFliesOnCast({ point: { pattern: "Diawl Bach", name: "Other", size: 12 } }),
    ).toEqual({ point: { pattern: "Diawl Bach", size: 12 } });
  });

  it("drops a position with neither a pattern nor a name", () => {
    expect(normaliseFliesOnCast({ point: { size: 12 }, top: { name: "  " } })).toBeNull();
  });

  it("treats the same fly in another case as no change", () => {
    expect(samePattern("Killer Shrimp", "killer shrimp ")).toBe(true);
    expect(samePattern("Killer Shrimp", "Diawl Bach")).toBe(false);
    expect(samePattern(null, "Diawl Bach")).toBe(false);
  });
});

describe("267 Task 3 — a fix places an event only when recent and accurate", () => {
  it("uses a fix from the last 2 minutes that is 50 m or better", () => {
    expect(usableFix(point(119, 50), NOW)).toEqual({
      latitude: 52.3,
      longitude: -0.31,
      accuracy: 50,
      timestamp: new Date(NOW - 119_000).toISOString(),
    });
  });

  it("refuses a fix older than 2 minutes", () => {
    expect(usableFix(point(121, 5), NOW)).toBeNull();
  });

  it("refuses a fix worse than 50 m, or with no accuracy", () => {
    expect(usableFix(point(10, 51), NOW)).toBeNull();
    expect(usableFix(point(10, null), NOW)).toBeNull();
  });

  it("has no fix before the first point", () => {
    expect(usableFix(null, NOW)).toBeNull();
  });

  it("writes the three position columns from a fix and none without one", () => {
    expect(fixFields(usableFix(point(10, 8), NOW))).toEqual({
      latitude: 52.3,
      longitude: -0.31,
      gps_accuracy: 8,
    });
    expect(fixFields(null)).toEqual({});
  });
});

describe("267 Task 4 — species in the canonical spelling", () => {
  it("offers Rainbow Trout, never Rainbow, on both live lists", () => {
    for (const list of Object.values(SPECIES_BY_VENUE)) {
      expect(list).toContain("Rainbow Trout");
      expect(list).not.toContain("Rainbow");
    }
  });

  it("gives the catch editor the full list and the same default", () => {
    expect(CATCH_SPECIES).toEqual([
      "Rainbow Trout", "Brown Trout", "Brook Trout", "Tiger Trout", "Blue Trout",
      "Grayling", "Sea Trout", "Salmon", "Other",
    ]);
    expect(DEFAULT_CATCH_SPECIES).toBe("Rainbow Trout");
  });
});
