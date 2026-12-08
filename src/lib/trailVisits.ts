// Snap a map tap to the session's GPS trail (place -> time). The inverse of
// deriveFixFromTrail (time -> place); both interpolate the same segments linearly,
// so the time and the marker stay in step. Port of the phone's snapToTrail.ts.
import type { TrailPoint } from "@/services/diaryService";

export interface TrailVisit {
  /** The moment on the trail closest to the tap, ms since epoch. */
  timeMs: number;
  /** Distance from the tap to the trail at that moment, metres. */
  distanceM: number;
}

// Two hits closer together in time than this are one visit, even if a stray fix
// between them fell outside the radius (GPS jitter). At one fix a minute, two bad
// fixes in a row keep the trail out of the radius for just over two minutes.
const MERGE_GAP_MS = 3 * 60 * 1000;

interface Pt { x: number; y: number; t: number }

function ms(p: TrailPoint): number { return Date.parse(p.timestamp); }

function projector(lat0: number, lon0: number) {
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
  const ky = 110540;
  return (lat: number, lon: number) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * ky });
}

export function findTrailVisits(
  trail: readonly TrailPoint[] | null | undefined,
  tap: { lat: number; lon: number },
  radiusM: number,
): TrailVisit[] {
  const fixes = (trail ?? [])
    .filter((p) => p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) && !Number.isNaN(ms(p)))
    .slice()
    .sort((a, b) => ms(a) - ms(b));
  if (fixes.length === 0) return [];

  const proj = projector(tap.lat, tap.lon);
  const pts: Pt[] = fixes.map((p) => ({ ...proj(Number(p.latitude), Number(p.longitude)), t: ms(p) }));

  const hits: { seg: number; timeMs: number; d: number; enterMs: number; exitMs: number }[] = [];
  if (pts.length === 1) {
    const d = Math.hypot(pts[0].x, pts[0].y);
    if (d <= radiusM) hits.push({ seg: 0, timeMs: pts[0].t, d, enterMs: pts[0].t, exitMs: pts[0].t });
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const dot = a.x * dx + a.y * dy;
    const u = len2 > 0 ? Math.max(0, Math.min(1, -dot / len2)) : 0;
    const d = Math.hypot(a.x + u * dx, a.y + u * dy);
    if (d > radiusM) continue;
    let uIn = 0;
    let uOut = 1;
    if (len2 > 0) {
      const root = Math.sqrt(Math.max(0, dot * dot - len2 * (a.x * a.x + a.y * a.y - radiusM * radiusM)));
      uIn = Math.max(0, Math.min(1, (-dot - root) / len2));
      uOut = Math.max(0, Math.min(1, (-dot + root) / len2));
    }
    const span = b.t - a.t;
    hits.push({ seg: i, timeMs: Math.round(a.t + u * span), d, enterMs: a.t + uIn * span, exitMs: a.t + uOut * span });
  }

  // Consecutive segments are one pass only if the shared vertex is inside the radius.
  // The merge window runs from when the trail last LEFT the radius to when it next entered.
  const visits: TrailVisit[] = [];
  let prevSeg = -2;
  let lastExitMs = -Infinity;
  for (const h of hits) {
    const last = visits[visits.length - 1];
    const v = pts[h.seg];
    const contiguous = h.seg === prevSeg + 1 && Math.hypot(v.x, v.y) <= radiusM;
    const sameRun = contiguous || h.enterMs - lastExitMs <= MERGE_GAP_MS;
    if (last && sameRun) {
      if (h.d < last.distanceM) { last.timeMs = h.timeMs; last.distanceM = h.d; }
    } else {
      visits.push({ timeMs: h.timeMs, distanceM: h.d });
    }
    prevSeg = h.seg;
    lastExitMs = Math.max(lastExitMs, h.exitMs);
  }
  return visits;
}

/** Snap radius for the visible map: about 6% of its height, 20 m to 300 m. */
export function snapRadiusForZoom(latitudeDelta: number): number {
  const visibleM = latitudeDelta * 110540;
  return Math.max(20, Math.min(300, visibleM * 0.06));
}
