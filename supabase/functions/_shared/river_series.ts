/**
 * One gauge series for the river card, from raw readings (any spacing). Replaces three copies of the daily averaging in
 * get-river-conditions (Lovable 343): at 08:00 an average since midnight hides the morning, so the height is the latest
 * reading and the trend is read from three-hour blocks by riverMove. No imports; the hub uses the same file unchanged.
 */
export interface RiverReading { dateTime: string; value: number }
export interface RiverSeries {
  latest_value: number;
  latest_date: string; // YYYY-MM-DD of the latest reading
  latest_time: string; // YYYY-MM-DDTHH:MM, or the date alone for a daily series
  delta_7d: number | null; // latest day's mean against the mean seven days of readings before, as until now
  n_days: number;
  blocks: [string, number][]; // the last reading in each three-hour block, oldest first: riverMove's input
}

export function summariseSeries(readings: RiverReading[]): RiverSeries | null {
  const pts = readings
    .filter(r => typeof r.value === 'number' && Number.isFinite(r.value) && /^\d{4}-\d{2}-\d{2}/.test(r.dateTime))
    .map(r => ({ t: r.dateTime.slice(0, 16), v: r.value }))
    .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  if (pts.length === 0) return null;
  const days = new Map<string, { sum: number; n: number }>();
  const blocks = new Map<string, [string, number]>();
  for (const { t, v } of pts) {
    const day = t.slice(0, 10);
    const d = days.get(day) ?? { sum: 0, n: 0 };
    d.sum += v;
    d.n += 1;
    days.set(day, d);
    blocks.set(`${day}/${Math.floor(Number(t.slice(11, 13) || 0) / 3)}`, [t, v]);
  }
  const means = [...days.values()].map(d => d.sum / d.n);
  const last = pts[pts.length - 1];
  return {
    latest_value: last.v,
    latest_date: last.t.slice(0, 10),
    latest_time: last.t,
    delta_7d: means.length >= 8 ? means[means.length - 1] - means[means.length - 8] : null,
    n_days: days.size,
    blocks: [...blocks.values()],
  };
}
