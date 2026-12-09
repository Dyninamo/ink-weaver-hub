// Prompt 295: the PWA files a venue request; it never writes a venue.
export interface VenueRequestInput {
  userId: string;
  name: string;
  waterType: "stillwater" | "river";
  county: string | null;
  regionName: string | null;
  latitude: number | null;
  longitude: number | null;
  postcode: string;
}

export function buildVenueRequest(input: VenueRequestInput, uuid: string = crypto.randomUUID()) {
  const name = input.name.trim();
  const postcode = input.postcode.trim();
  return {
    request_id: `req_pwa_${uuid}`,
    user_id: input.userId,
    source: "pwa",
    queried_name: name,
    extracted_name: name,
    water_type: input.waterType,
    water_type_id: input.waterType === "stillwater" ? 1 : 3,
    county: input.county,
    full_query: [name, input.county, input.regionName].filter(Boolean).join(" "),
    latitude: input.latitude,
    longitude: input.longitude,
    user_notes: postcode ? `postcode: ${postcode}` : null,
  };
}

/** The database refuses a request over the limits (5 in 24 hours, 20 waiting) with check_violation. */
export function isRequestCapError(err: { code?: string } | null | undefined): boolean {
  return err?.code === "23514";
}
