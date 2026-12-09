// Prompt 294 — session weather is for the venue by id, else the angler's own position; never a name match.
import { describe, expect, it } from "vitest";
import { pickWeatherPosition } from "../../supabase/functions/poll-session-weather/position";

const REYKJAVIK = { latitude: 64.1466, longitude: -21.9426 };
const none = { latitude: null, longitude: null };

describe("294 weather position", () => {
  it("a session with a venue uses the venue's position", () => {
    expect(pickWeatherPosition({
      venue: { latitude: 52.9, longitude: -0.05 }, latestTrailPoint: REYKJAVIK,
      latestEventWithPosition: null, sessionPositions: [],
    })).toEqual({ latitude: 52.9, longitude: -0.05, position_source: "venue" });
  });

  it("no venue (Home): the newest trail point", () => {
    expect(pickWeatherPosition({
      venue: null, latestTrailPoint: REYKJAVIK,
      latestEventWithPosition: { latitude: 1, longitude: 1 }, sessionPositions: [{ latitude: 2, longitude: 2 }],
    })).toEqual({ ...REYKJAVIK, position_source: "angler" });
  });

  it("no trail: the newest event with a position, then the session's own position", () => {
    expect(pickWeatherPosition({
      venue: null, latestTrailPoint: null, latestEventWithPosition: REYKJAVIK, sessionPositions: [{ latitude: 2, longitude: 2 }],
    })).toEqual({ ...REYKJAVIK, position_source: "angler" });
    expect(pickWeatherPosition({
      venue: null, latestTrailPoint: none, latestEventWithPosition: none, sessionPositions: [none, REYKJAVIK],
    })).toEqual({ ...REYKJAVIK, position_source: "angler" });
  });

  it("nothing found: no position, so nothing is fetched", () => {
    expect(pickWeatherPosition({
      venue: null, latestTrailPoint: null, latestEventWithPosition: null, sessionPositions: [none, none],
    })).toBeNull();
    expect(pickWeatherPosition({
      venue: null, latestTrailPoint: { latitude: 0, longitude: 0 }, latestEventWithPosition: null, sessionPositions: [],
    })).toBeNull();
  });
});
