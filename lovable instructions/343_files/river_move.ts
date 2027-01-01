/**
 * Is the river rising, falling or steady, and how many days since it peaked? A port of master's reference
 * scripts/advise/river_move.py, pinned by the same cases (config/river_move_cases.json, __tests__/river_move.test.ts).
 * No imports, so get-river-conditions can use the same file unchanged. Change the Python first, regenerate the
 * cases, then the copies. Nothing on the phone calls it: the server builds the river card.
 */
export type RiverMove = {
  trend: 'rising' | 'falling' | 'steady';
  stage: 'rising' | 'early_fall' | 'late_fall' | 'settled' | null;
  days_since_peak: number | null;
};

const LIFT = 0.25; // of the gauge's normal range (p25-p75): a rise worth the name
const LIFT_UP = 0.08; // the same once the river is above that range (wading safety)
const TICK = 0.03; // a wobble at the top is not yet a fall
const EARLY = 0.5;
const LATE = 0.15;
const MAX_GAP = 3; // days without readings before starting again
const DEFAULT_RANGE = { flow: 0.7, level: 0.2 };
const when = (t: string) => Date.parse(t.length > 10 ? `${t.slice(0, 16)}:00Z` : `${t}T00:00:00Z`) / 86400000;

/** `days`: [YYYY-MM-DD or YYYY-MM-DDTHH:MM, value] pairs, any order; the last is "now". Live: the last reading in
 *  each three-hour block, never daily means (at 08:00 they hide the morning). */
export function riverMove(
  days: [string, number | null][],
  kind: 'flow' | 'level',
  p25: number | null = null,
  p75: number | null = null,
): RiverMove {
  const flow = kind === 'flow';
  const scale = (v: number) => (flow ? Math.log(v) : v);
  const pts = days
    .filter((d): d is [string, number] => d[1] != null && Number.isFinite(d[1]) && (d[1] > 0 || !flow))
    .map(([d, v]) => ({ day: when(d), v: scale(v) }))
    .sort((a, b) => a.day - b.day);
  if (pts.length < 2) return { trend: 'steady', stage: null, days_since_peak: null };
  let range = 0;
  if (p25 != null && p75 != null && (!flow || p25 > 0)) range = scale(p75) - scale(p25);
  if (!(range > 0)) range = DEFAULT_RANGE[kind];
  const need = LIFT * range;
  const tick = TICK * range;
  const top = p75 == null || (flow && p75 <= 0) ? null : scale(p75);
  let topDay: number | null = null;
  let climbing = false;
  let pre = pts[0].v;
  let peak = pre;
  let low = pre;
  let start = 0;
  for (let n = 1; n < pts.length; n++) {
    const { day, v } = pts[n];
    if (day - pts[n - 1].day > MAX_GAP) {
      pre = peak = low = v;
      topDay = null;
      climbing = false;
      start = n;
    } else if (climbing) {
      if (v > peak) {
        peak = v;
        topDay = day;
      } else if (v <= peak - tick) {
        climbing = false;
        low = v;
      }
    } else {
      low = Math.min(low, v);
      if (v - low >= (top != null && v > top ? LIFT_UP * range : need)) {
        climbing = true;
        pre = low;
        peak = v;
        topDay = day;
      }
    }
  }
  const last = pts[pts.length - 1];
  if (topDay == null) {
    const back = pts.slice(start).filter(p => last.day - p.day >= 3);
    const falling = back.length > 0 && back[back.length - 1].v - last.v >= need / 2;
    return { trend: falling ? 'falling' : 'steady', stage: null, days_since_peak: null };
  }
  const since = Math.floor(last.day) - Math.floor(topDay);
  if (climbing) return { trend: 'rising', stage: 'rising', days_since_peak: since };
  const left = (last.v - pre) / Math.max(peak - pre, 1e-9);
  const stage = left > EARLY ? 'early_fall' : left > LATE ? 'late_fall' : 'settled';
  return { trend: stage === 'settled' ? 'steady' : 'falling', stage, days_since_peak: since };
}
