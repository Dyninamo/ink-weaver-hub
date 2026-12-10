// 306 S6 — when the shared venue→gauge map may be read or written.
// No Deno or network use: the tests import this file.
import { isListed } from "../_shared/venue_visibility.ts";

export const VENUE_NAME_MAX = 120;
export const PERSIST_MAX_KM = 2;

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function isAutoMatch(matchType: string | null | undefined): boolean {
  return String(matchType ?? "").endsWith("_auto");
}

/**
 * A stored row is used as it is unless a request discovered it (`*_auto`): then its gauge must be
 * within `maxKm` of this request's position. `gaugeKm` is null when the gauge is not near the request.
 */
export function keepMappedRow(matchType: string | null | undefined, gaugeKm: number | null, maxKm: number): boolean {
  if (!isAutoMatch(matchType)) return true;
  return gaugeKm != null && Number.isFinite(gaugeKm) && gaugeKm <= maxKm;
}

export interface NamedVenue { lifecycle?: string | null; latitude?: number | null; longitude?: number | null }

/**
 * A discovered mapping is stored only for a listed venue of exactly this name, when the request's
 * position is within 2 km of it and the caller sent no river_hint.
 */
export function mayPersistMapping(venues: NamedVenue[] | null | undefined, lat: number, lon: number, hintSent: boolean): boolean {
  if (hintSent) return false;
  return (venues ?? []).some((v) =>
    isListed(v.lifecycle) &&
    typeof v.latitude === "number" && typeof v.longitude === "number" &&
    distanceKm(lat, lon, v.latitude, v.longitude) <= PERSIST_MAX_KM);
}
