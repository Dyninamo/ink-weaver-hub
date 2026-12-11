// Prompt 298 — when a weather snapshot was taken. No Deno or network use, so the tests import this file.
// `observed_at` is the instant (UTC); `utc_offset_min` is how far the clock at the weather's position
// is ahead of UTC (OpenWeather's `timezone`, seconds east of UTC, for the requested position);
// `time` is "HH:MM" on that clock. With no usable offset the UK clock is used, as before 298.
import { ukOffsetMinutes } from "../_shared/session_allocation.ts";

export interface SnapshotClock { observed_at: string; utc_offset_min: number; time: string }

export function snapshotClock(nowMs: number, owmTimezoneSeconds: unknown): SnapshotClock {
  const usable = typeof owmTimezoneSeconds === "number" && Number.isFinite(owmTimezoneSeconds) &&
    Math.abs(owmTimezoneSeconds) <= 18 * 3600;
  const offset = usable ? Math.round((owmTimezoneSeconds as number) / 60) : ukOffsetMinutes(nowMs);
  const local = new Date(nowMs + offset * 60000);
  const two = (n: number) => String(n).padStart(2, "0");
  return {
    observed_at: new Date(nowMs).toISOString(),
    utc_offset_min: offset,
    time: `${two(local.getUTCHours())}:${two(local.getUTCMinutes())}`,
  };
}

/**
 * 310: MET Norway sends no time zone, so the clock at a position is worked out here, in seconds
 * east of UTC (the shape OpenWeather's `timezone` had): the UK clock in Britain and Ireland,
 * UTC in Iceland, and elsewhere the nearest whole hour for the longitude. That last rule is an
 * approximation (no summer time, no borders); `observed_at` is always exact.
 */
export function positionUtcOffsetSeconds(lat: number, lon: number, nowMs: number): number {
  if (lat >= 49 && lat <= 61.5 && lon >= -11 && lon <= 2.5) return ukOffsetMinutes(nowMs) * 60;
  if (lat >= 62.5 && lat <= 67.5 && lon >= -25.5 && lon <= -12.5) return 0;
  return Math.round(lon / 15) * 3600;
}
