// Prompt 296: the PWA asks the request-venue service for a water; it never writes a venue or a request itself.
export { isReservedName } from "../../supabase/functions/_shared/reserved_venue_names";

export interface VenueRequestInput {
  name: string;
  waterType: "stillwater" | "river";
  county: string | null;
  regionId: number | null;
  latitude: number;
  longitude: number;
  postcode: string;
}

export interface VenueCandidate {
  venue_id: string;
  name: string;
  level: string;
  distance_m: number | null;
  reason: "alias" | "name" | "pin" | "close_name";
  provisional: boolean;
}

export type RequestVenueResult =
  | { status: "candidates"; candidates: VenueCandidate[] }
  | { status: "provisional" | "aliased"; venue_id: string; request_id: string };

/** The body for request-venue. The same request_id is sent on every step of one request. */
export function buildRequestVenueBody(
  input: VenueRequestInput,
  requestId: string,
  choice: { confirmVenueId?: string; forceNew?: boolean } = {},
) {
  const postcode = input.postcode.trim();
  return {
    request_id: requestId,
    source: "pwa" as const,
    name: input.name.trim(),
    water_type: input.waterType,
    latitude: input.latitude,
    longitude: input.longitude,
    ...(input.county ? { county: input.county } : {}),
    ...(input.regionId != null ? { region_id: input.regionId } : {}),
    ...(postcode ? { notes: `postcode: ${postcode}` } : {}),
    ...(choice.confirmVenueId ? { confirm_venue_id: choice.confirmVenueId } : {}),
    ...(choice.forceNew ? { force_new: true } : {}),
  };
}

export function newRequestId(uuid: string = crypto.randomUUID()): string {
  return `req_pwa_${uuid}`;
}

/** "350 m away" / "2.4 km away"; nothing when the venue has no position. */
export function formatDistance(metres: number | null): string | null {
  if (metres == null) return null;
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m away`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km away`;
}
