export interface BeatRow {
  venue_id: string;
  name: string;
  parent_id: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface BeatFix {
  lat: number;
  lng: number;
  source: string;
  accuracy?: number;
  timestamp?: number;
}

export function beatsOf<T extends BeatRow>(riverId: string, rows: T[]): T[] {
  return rows.filter(row => row.parent_id === riverId).sort((a, b) => a.name.localeCompare(b.name));
}

export function usableBeatFix(fix: BeatFix | null | undefined, now = Date.now()): boolean {
  return !!fix && fix.source === "gps" && Number.isFinite(fix.lat) && Math.abs(fix.lat) <= 90
    && Number.isFinite(fix.lng) && Math.abs(fix.lng) <= 180
    && Number.isFinite(fix.accuracy) && fix.accuracy! >= 0 && fix.accuracy! <= 200
    && Number.isFinite(fix.timestamp) && now - fix.timestamp! >= 0 && now - fix.timestamp! < 600_000;
}

export function beatChoiceFor<T extends BeatRow>(
  _river: { venue_id: string }, beats: T[], fix: BeatFix | null | undefined, now = Date.now(),
): { beats: (T & { distanceKm?: number })[]; suggestion: T | null } {
  if (!usableBeatFix(fix, now)) {
    return { beats: [...beats].sort((a, b) => a.name.localeCompare(b.name)), suggestion: null };
  }
  const rad = (n: number) => n * Math.PI / 180;
  const ranked = beats.map<T & { distanceKm?: number }>(beat => {
    if (beat.latitude == null || beat.longitude == null || !Number.isFinite(beat.latitude) || !Number.isFinite(beat.longitude)) return { ...beat };
    const h = Math.sin(rad(beat.latitude - fix!.lat) / 2) ** 2
      + Math.cos(rad(fix!.lat)) * Math.cos(rad(beat.latitude)) * Math.sin(rad(beat.longitude - fix!.lng) / 2) ** 2;
    return { ...beat, distanceKm: 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h))) };
  }).sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.name.localeCompare(b.name));
  const nearest = ranked[0];
  const ambiguous = nearest && ranked.slice(1).some(beat =>
    (beat.latitude === nearest.latitude && beat.longitude === nearest.longitude)
    || (beat.distanceKm != null && beat.distanceKm - nearest.distanceKm! <= 0.2));
  return { beats: ranked, suggestion: nearest?.distanceKm != null && nearest.distanceKm <= 1 && !ambiguous ? nearest : null };
}

export function wholeRiverNote(name: string): string {
  return `Advice for the ${name} as a whole. Pick a beat for its own rules and season.`;
}