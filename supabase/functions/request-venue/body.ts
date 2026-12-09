// Prompt 296 — request-venue input. Pure, so the tests run the code that is deployed.
import { isReservedName } from "../_shared/reserved_venue_names.ts";

export interface RequestVenueBody {
  name: string;
  latitude: number | null;
  longitude: number | null;
  water_type: "stillwater" | "river";
  county: string | null;
  region_id: number | null;
  website_url: string | null;
  facebook_url: string | null;
  notes: string | null;
  request_id: string | null;
  confirm_venue_id: string | null;
  force_new: boolean;
  source: "phone" | "pwa";
}

const KEYS = new Set([
  "name", "latitude", "longitude", "water_type", "county", "region_id", "website_url",
  "facebook_url", "notes", "request_id", "confirm_venue_id", "force_new", "source",
]);

type Parsed = { ok: true; body: RequestVenueBody } | { ok: false; error: string };

export function parseRequestVenueBody(raw: unknown): Parsed {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "body must be a JSON object" };
  const b = raw as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => !KEYS.has(k));
  if (unknown.length > 0) return { ok: false, error: `unknown field(s): ${unknown.join(", ")}` };

  const optString = (k: string, max: number): string | null | { error: string } => {
    const v = b[k];
    if (v === undefined || v === null || v === "") return null;
    if (typeof v !== "string") return { error: `${k} must be text` };
    const t = v.trim();
    if (t.length > max) return { error: `${k} must be at most ${max} characters` };
    return t || null;
  };
  const optUrl = (k: string) => {
    const v = optString(k, 500);
    if (v && typeof v === "string" && !v.startsWith("https://")) return { error: `${k} must start with https://` };
    return v;
  };
  const optNumber = (k: string, min: number, max: number): number | null | { error: string } => {
    const v = b[k];
    if (v === undefined || v === null) return null;
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return { error: `${k} must be a number from ${min} to ${max}` };
    return v;
  };

  if (typeof b.name !== "string") return { ok: false, error: "name is required" };
  const name = b.name.trim();
  if (name.length < 1 || name.length > 200) return { ok: false, error: "name must be 1 to 200 characters" };
  if (isReservedName(name)) return { ok: false, error: "that name is reserved" };
  if (b.water_type !== "stillwater" && b.water_type !== "river") return { ok: false, error: "water_type must be stillwater or river" };
  const source = b.source === undefined ? "pwa" : b.source;
  if (source !== "phone" && source !== "pwa") return { ok: false, error: "source must be phone or pwa" };
  if (b.force_new !== undefined && typeof b.force_new !== "boolean") return { ok: false, error: "force_new must be true or false" };

  const fields = {
    latitude: optNumber("latitude", -90, 90),
    longitude: optNumber("longitude", -180, 180),
    county: optString("county", 100),
    website_url: optUrl("website_url"),
    facebook_url: optUrl("facebook_url"),
    notes: optString("notes", 2000),
    request_id: optString("request_id", 80),
    confirm_venue_id: optString("confirm_venue_id", 100),
  };
  for (const v of Object.values(fields)) {
    if (v && typeof v === "object") return { ok: false, error: v.error };
  }
  let region_id: number | null = null;
  if (b.region_id !== undefined && b.region_id !== null) {
    if (typeof b.region_id !== "number" || !Number.isInteger(b.region_id) || b.region_id < 1) return { ok: false, error: "region_id must be a whole number" };
    region_id = b.region_id;
  }
  const requestId = fields.request_id as string | null;
  if (requestId !== null && requestId.length < 4) return { ok: false, error: "request_id must be 4 to 80 characters" };
  const confirm = fields.confirm_venue_id as string | null;
  if (confirm && b.force_new === true) return { ok: false, error: "send confirm_venue_id or force_new, not both" };
  const latitude = fields.latitude as number | null;
  const longitude = fields.longitude as number | null;
  if (!confirm && (latitude === null || longitude === null)) return { ok: false, error: "latitude and longitude are required" };

  return {
    ok: true,
    body: {
      name, latitude, longitude, water_type: b.water_type, source,
      county: fields.county as string | null, region_id,
      website_url: fields.website_url as string | null, facebook_url: fields.facebook_url as string | null,
      notes: fields.notes as string | null, request_id: requestId, confirm_venue_id: confirm,
      force_new: b.force_new === true,
    },
  };
}
