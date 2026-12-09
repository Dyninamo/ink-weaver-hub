// Prompt 294 — where a session's weather is for. No Deno or network use, so the tests import this file.
// 1. the session's venue, by id; 2. the angler's own latest position for this session (newest trail
// point, else newest event with a position, else the session's own position); 3. nothing: no fetch.
// A venue is never found by its name here.
export type PositionSource = "venue" | "angler";
export interface LatLon { latitude: number | null | undefined; longitude: number | null | undefined }
export interface WeatherPosition { latitude: number; longitude: number; position_source: PositionSource }

function usable(p: LatLon | null | undefined): p is { latitude: number; longitude: number } {
  return !!p && typeof p.latitude === "number" && typeof p.longitude === "number" &&
    Number.isFinite(p.latitude) && Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180 &&
    !(p.latitude === 0 && p.longitude === 0);
}

export function pickWeatherPosition(input: {
  /** The venues_new row for the session's venue_id; null when the session has no venue_id. */
  venue: LatLon | null | undefined;
  latestTrailPoint: LatLon | null | undefined;
  latestEventWithPosition: LatLon | null | undefined;
  /** The session's own position columns, most recent first. */
  sessionPositions: Array<LatLon | null | undefined>;
}): WeatherPosition | null {
  if (usable(input.venue)) {
    return { latitude: input.venue.latitude, longitude: input.venue.longitude, position_source: "venue" };
  }
  for (const p of [input.latestTrailPoint, input.latestEventWithPosition, ...input.sessionPositions]) {
    if (usable(p)) return { latitude: p.latitude, longitude: p.longitude, position_source: "angler" };
  }
  return null;
}
