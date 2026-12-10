// 307: the locations of a shared report come from the sharer's own `queries`
// row, which its owner can edit. They are rebuilt here before they leave the
// service, so an old cached app bundle that still writes them as HTML gets
// nothing it can run. No Deno or network use: the unit tests import this file.

export const MAX_LOCATIONS = 20;
export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 500;
const TYPES = ["hotSpot", "goodArea", "entryPoint"] as const;
export type SharedLocationType = typeof TYPES[number];

export interface SharedLocation {
  name: string;
  description: string;
  type: SharedLocationType;
  coordinates: [number, number];
}

function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[<>]/g, "").slice(0, max);
}

function finite(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

export function cleanLocations(stored: unknown): SharedLocation[] {
  if (!Array.isArray(stored)) return [];
  const out: SharedLocation[] = [];
  for (const item of stored) {
    if (out.length >= MAX_LOCATIONS) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const loc = item as Record<string, unknown>;
    const c = loc.coordinates;
    if (!Array.isArray(c) || c.length !== 2) continue;
    if (!finite(c[0], -90, 90) || !finite(c[1], -180, 180)) continue;
    const type = TYPES.includes(loc.type as SharedLocationType) ? (loc.type as SharedLocationType) : "hotSpot";
    out.push({
      name: text(loc.name, MAX_NAME),
      description: text(loc.description, MAX_DESCRIPTION),
      type,
      coordinates: [c[0], c[1]],
    });
  }
  return out;
}
