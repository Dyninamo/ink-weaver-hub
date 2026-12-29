// 306 S6 / 321 — legacy mapping validity and master-owned gauge decisions.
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

/** 321: master's decision for a venue, a row of venue_gauge. */
export interface GaugeDecision { status?: string | null; station_id?: string | null }
export type GaugePlan =
  | { kind: "only"; station_id: string }  // mapped: this gauge and no other
  | { kind: "none" }                      // explicit none: no_gauge, no fallbacks
  | { kind: "legacy" };                   // no row, 'review' or a bad row: the path used today

export function gaugePlan(d: GaugeDecision | null | undefined): GaugePlan {
  if (d?.status === "none") return { kind: "none" };
  if (d?.status === "mapped" && d.station_id) return { kind: "only", station_id: d.station_id };
  return { kind: "legacy" };
}

/** The unavailable_reason when no candidate gave a reading. A mapped gauge that is silent is
 *  "gauge_unreachable", never "no_gauge": the river has a gauge, it did not answer. */
export function noReadingReason(plan: GaugePlan, anyErrored: boolean): "gauge_unreachable" | "no_gauge" {
  if (plan.kind === "only") return "gauge_unreachable";
  return anyErrored ? "gauge_unreachable" : "no_gauge";
}

export interface NamedVenueRow extends NamedVenue { venue_id: string }

/** 321: the venue a request that sent only a name means: the listed venue of exactly that name
 *  within 2 km of the request; else the only listed venue of that name; else none. */
export function resolveVenueByName(rows: NamedVenueRow[] | null | undefined, lat: number, lon: number): NamedVenueRow | null {
  const listed = (rows ?? []).filter((v) => isListed(v.lifecycle));
  const near = listed.filter((v) =>
    typeof v.latitude === "number" && typeof v.longitude === "number" &&
    distanceKm(lat, lon, v.latitude, v.longitude) <= PERSIST_MAX_KM);
  if (near.length === 1) return near[0];
  if (near.length === 0 && listed.length === 1) return listed[0];
  return null;
}
