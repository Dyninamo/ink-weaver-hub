import { describe, it, expect } from "vitest";
import { buildVenueRequest, isRequestCapError } from "./venueRequest";

const base = {
  userId: "u1", name: "  Pitsford Water ", waterType: "stillwater" as const,
  county: "Northamptonshire", regionName: "East Midlands",
  latitude: 52.3, longitude: -0.9, postcode: " NN6 9SJ ",
};

describe("buildVenueRequest (295)", () => {
  it("files a pwa request with the trimmed name, position and postcode note", () => {
    expect(buildVenueRequest(base, "abc")).toEqual({
      request_id: "req_pwa_abc", user_id: "u1", source: "pwa",
      queried_name: "Pitsford Water", extracted_name: "Pitsford Water",
      water_type: "stillwater", water_type_id: 1, county: "Northamptonshire",
      full_query: "Pitsford Water Northamptonshire East Midlands",
      latitude: 52.3, longitude: -0.9, user_notes: "postcode: NN6 9SJ",
    });
  });
  it("a river is water type 3, and no postcode leaves no note", () => {
    const r = buildVenueRequest({ ...base, waterType: "river", county: null, regionName: null, postcode: "" }, "x");
    expect(r.water_type_id).toBe(3);
    expect(r.user_notes).toBeNull();
    expect(r.full_query).toBe("Pitsford Water");
  });
  it("never sets what only master may set", () => {
    const r = buildVenueRequest(base, "x") as Record<string, unknown>;
    for (const k of ["status", "venue_id", "notes", "processed_at"]) expect(k in r).toBe(false);
  });
  it("recognises the limit refusal", () => {
    expect(isRequestCapError({ code: "23514" })).toBe(true);
    expect(isRequestCapError({ code: "42501" })).toBe(false);
  });
});
