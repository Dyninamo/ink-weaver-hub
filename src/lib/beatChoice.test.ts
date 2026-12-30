import { describe, expect, it } from "vitest";
import { beatsOf, beatChoiceFor, wholeRiverNote, type BeatRow } from "./beatChoice";

const river = { venue_id: "R" };
const now = Date.UTC(2026, 11, 30, 12);
const near: BeatRow = { venue_id: "N", name: "Near", parent_id: "R", latitude: 52, longitude: -3 };
const far: BeatRow = { ...near, venue_id: "F", name: "Far", latitude: 52.1 };
const gps = { lat: 52.001, lng: -3, source: "gps", accuracy: 20, timestamp: now };
const choose = (fix = gps, beats = [near, far]) => beatChoiceFor(river, beats, fix, now);
const names = (beats: BeatRow[]) => beats.map(b => b.name);

describe("334 river or beat", () => {
  it("finds only direct children, alphabetically, without changing input", () => {
    const rows = [near, { ...near, parent_id: "S" }, far];
    expect(names(beatsOf("R", rows))).toEqual(["Far", "Near"]);
    expect(rows[0]).toBe(near);
  });
  it("uses A–Z and no suggestion without a fix", () => {
    const result = beatChoiceFor(river, [near, far], null, now);
    expect(names(result.beats)).toEqual(["Far", "Near"]);
    expect(result.suggestion).toBeNull();
    expect(result.beats.every(b => b.distanceKm == null)).toBe(true);
  });
  it("suggests Near with accurate fresh GPS, with km nearest first", () => {
    const result = choose();
    expect(result.suggestion?.name).toBe("Near");
    expect(names(result.beats)).toEqual(["Near", "Far"]);
    expect(result.beats[0].distanceKm).toBeCloseTo(0.1112, 3);
  });
  it.each([
    { ...gps, accuracy: 500 }, { ...gps, source: "postcode" }, { ...gps, source: "manual" },
    { ...gps, timestamp: now - 600_000 }, { ...gps, timestamp: now + 1 },
    { ...gps, accuracy: undefined }, { ...gps, timestamp: undefined },
  ])("rejects an unusable fix %j", fix => {
    const result = choose(fix);
    expect(result.suggestion).toBeNull();
    expect(names(result.beats)).toEqual(["Far", "Near"]);
  });
  it("accepts 200 m and an age just under ten minutes", () => {
    expect(choose({ ...gps, accuracy: 200, timestamp: now - 599_999 }).suggestion?.name).toBe("Near");
  });
  it("does not suggest either distant beat", () => {
    expect(choose({ ...gps, lat: 52.05 }).suggestion).toBeNull();
  });
  it("never guesses between shared positions", () => {
    const beats = [{ ...near, name: "A" }, { ...near, venue_id: "B", name: "B" }];
    expect(choose({ ...gps, lat: 52.0005 }, beats).suggestion).toBeNull();
  });
  it("does not guess with a rival within 0.2 km of being as near", () => {
    const beats = [{ ...near, name: "A" }, { ...near, venue_id: "B", name: "B", latitude: 52.001 }];
    expect(choose({ ...gps, lat: 52.0005 }, beats).suggestion).toBeNull();
  });
  it("does not invent a position for a beat without coordinates", () => {
    expect(choose(gps, [{ ...near, latitude: null }]).suggestion).toBeNull();
    expect(choose(gps, []).suggestion).toBeNull();
  });
  it("uses the exact whole-river wording", () => {
    expect(wholeRiverNote("Upper Wye")).toBe("Advice for the Upper Wye as a whole. Pick a beat for its own rules and season.");
  });
});