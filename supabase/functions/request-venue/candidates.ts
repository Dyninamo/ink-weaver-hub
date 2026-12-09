// Prompt 296 — "Did you mean…?" for a requested water. Pure: no network, no Deno.
import { normalise } from "../_shared/venue_name.ts";

export interface VenueRow {
  venue_id: string;
  name: string;
  full_name: string | null;
  level: string;
  latitude: number | null;
  longitude: number | null;
  lifecycle: string;
}
export type Reason = "alias" | "name" | "pin" | "close_name";
export interface Candidate {
  venue_id: string;
  name: string;
  level: string;
  distance_m: number | null;
  reason: Reason;
  provisional: boolean;
}

export const CLOSE_NAME_KM = 10;
export const CLOSE_NAME_SIMILARITY = 0.75;
export const PIN_M = 250;
export const MAX_CANDIDATES = 5;
const RANK: Record<Reason, number> = { alias: 0, name: 1, pin: 2, close_name: 3 };

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function levenshtein(a: string, b: string): number {
  const s = Array.from(a), t = Array.from(b);
  let prev = t.map((_, i) => i + 1);
  prev.unshift(0);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[t.length];
}

/** 1 − Levenshtein distance / longer length. */
export function similarity(a: string, b: string): number {
  const longer = Math.max(Array.from(a).length, Array.from(b).length);
  return longer === 0 ? 1 : 1 - levenshtein(a, b) / longer;
}

/** The two keys a name is looked up by. */
export function nameKeys(name: string): string[] {
  return [...new Set([normalise(name), normalise(name, { stripArea: false })])].filter(Boolean);
}

function sameWaterType(waterType: "stillwater" | "river", level: string): boolean {
  return waterType === "stillwater" ? level === "stillwater" : ["river", "beat", "section"].includes(level);
}

/**
 * `venues` is every venue the caller may be offered (rejected and merged ones are dropped here too);
 * `aliasVenueIds` are the venues a confirmed alias names for either key.
 */
export function findCandidates(
  input: { name: string; latitude: number; longitude: number; water_type: "stillwater" | "river" },
  venues: VenueRow[],
  aliasVenueIds: Set<string>,
): Candidate[] {
  const keys = nameKeys(input.name);
  const main = normalise(input.name);
  const found: Candidate[] = [];
  for (const v of venues) {
    if (v.lifecycle === "rejected" || v.lifecycle === "merged") continue;
    const distance = v.latitude != null && v.longitude != null
      ? haversineM(input.latitude, input.longitude, v.latitude, v.longitude) : null;
    let reason: Reason | null = null;
    if (aliasVenueIds.has(v.venue_id)) reason = "alias";
    else if (keys.includes(normalise(v.name)) || (v.full_name && keys.includes(normalise(v.full_name)))) reason = "name";
    else if (distance !== null && distance <= PIN_M && sameWaterType(input.water_type, v.level)) reason = "pin";
    else if (distance !== null && distance <= CLOSE_NAME_KM * 1000 && main
      && similarity(normalise(v.name), main) >= CLOSE_NAME_SIMILARITY) reason = "close_name";
    if (!reason) continue;
    found.push({
      venue_id: v.venue_id, name: v.name, level: v.level,
      distance_m: distance === null ? null : Math.round(distance),
      reason, provisional: v.lifecycle === "provisional",
    });
  }
  found.sort((a, b) => RANK[a.reason] - RANK[b.reason]
    || (a.distance_m ?? Infinity) - (b.distance_m ?? Infinity)
    || a.venue_id.localeCompare(b.venue_id));
  return found.slice(0, MAX_CANDIDATES);
}

/**
 * 297: a provisional venue asked for only by test logins is offered only to a test login.
 * `testOnlyIds` comes from the database (test_only_venue_ids).
 */
export function withoutTestOnly<T extends { venue_id: string }>(rows: T[], testOnlyIds: Iterable<string>, callerIsTest: boolean): T[] {
  if (callerIsTest) return rows;
  const hidden = new Set(testOnlyIds);
  return rows.filter((r) => !hidden.has(r.venue_id));
}
