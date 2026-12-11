/**
 * MET Norway Locationforecast 2.0: daily figures for a venue, and the rules MET sets.
 *
 * A port of master's Database/weather_metno.py (metno_series), the reference. The cases in
 * config/metno_cases.json (two recorded MET answers and master's daily figures for them) pin
 * both; __tests__/metno.test.ts runs them. Written for get-venue-advice & co. to copy unchanged
 * as supabase/functions/_shared/metno.ts (Lovable 310): no imports, so it runs in Deno and Jest.
 *
 * Decided by Nick, 2026-12-10 (docs/WEATHER_SWITCH_PLAN_2026-12.md): MET Norway for every
 * forecast; free for commercial use under CC BY 4.0. MET's rules, kept here:
 *   - a specific User-Agent naming the app and a contact URL (generic ones are blocked);
 *   - cache every answer and honour Expires; revalidate with If-Modified-Since; never poll;
 *   - coordinates at most 4 decimals;
 *   - credit "Weather data from MET Norway"; never call it Yr or use the Yr/NRK logos.
 * Units: wind m/s as MET gives it (shown in mph by the caller); temperature C; rain mm; hPa.
 */

export const METNO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
export const METNO_USER_AGENT = 'ItsCatching/1.0 (+https://itscatching.uk)';
export const METNO_CREDIT = 'Weather data from MET Norway';

export interface MetDay {
  date: string;                       // London date, YYYY-MM-DD
  temp_max_c: number | null;
  temp_min_c: number | null;
  temp_avg_c: number | null;
  precip_mm: number;
  wind_max_ms: number | null;
  wind_mean_ms: number | null;
  gust_max_ms: number | null;
  wind_direction_deg: number | null;  // speed-weighted mean of the day's steps
  cloud_pct: number | null;
  pressure_msl_hpa: number | null;
  pressure_surface_hpa: number | null; // sea-level pressure lowered by the ground height
  hours_covered: number;              // today: only the hours still to come
}

/** The request for a point: URL with coordinates at 4 decimals, and MET's required header. */
export function metnoRequest(lat: number, lon: number, lastModified?: string | null):
    { url: string; headers: Record<string, string> } {
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  const headers: Record<string, string> = { 'User-Agent': METNO_USER_AGENT };
  if (lastModified) headers['If-Modified-Since'] = lastModified;
  return { url: `${METNO_URL}?lat=${r4(lat)}&lon=${r4(lon)}`, headers };
}

/** Cache key for a point (the same 4-decimal rounding as the request). */
export const metnoKey = (lat: number, lon: number): string =>
  `${(Math.round(lat * 1e4) / 1e4).toFixed(4)},${(Math.round(lon * 1e4) / 1e4).toFixed(4)}`;

// ---------------------------------------------------------------- London time without Intl

function lastSundayUtc(y: number, m: number): number {        // m 1-12; day of month
  const last = new Date(Date.UTC(y, m, 0));
  return last.getUTCDate() - last.getUTCDay();
}
/** Minutes London is ahead of UTC at an instant: BST from 01:00 UTC on the last Sunday of
 *  March to 01:00 UTC on the last Sunday of October. */
export function londonOffsetMinutes(utcMs: number): number {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const start = Date.UTC(y, 2, lastSundayUtc(y, 3), 1);
  const end = Date.UTC(y, 9, lastSundayUtc(y, 10), 1);
  return utcMs >= start && utcMs < end ? 60 : 0;
}
export function londonDate(isoUtc: string): string {
  const ms = Date.parse(isoUtc);
  return new Date(ms + londonOffsetMinutes(ms) * 60000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- daily figures

const round1 = (x: number) => Math.round(x * 10) / 10;

function dominantDir(pairs: Array<[number, number]>): number | null {
  let x = 0, y = 0;
  for (const [d, s] of pairs) {
    x += s * Math.sin((d * Math.PI) / 180);
    y += s * Math.cos((d * Math.PI) / 180);
  }
  if (!pairs.length || (x === 0 && y === 0)) return null;
  return ((Math.round((Math.atan2(x, y) * 180) / Math.PI) % 360) + 360) % 360;
}

// deno-lint-ignore no-explicit-any
type Raw = any;

/** Every London day in a MET answer, in date order. */
export function dailyFromMet(raw: Raw): MetDay[] {
  const coords = raw?.geometry?.coordinates ?? [];
  const altM: number = coords.length > 2 && coords[2] != null ? coords[2] : 0;
  const byDay = new Map<string, Array<Record<string, number | null>>>();
  for (const ts of raw?.properties?.timeseries ?? []) {
    const inst = ts.data?.instant?.details ?? {};
    const one = ts.data?.next_1_hours;
    const nxt = one ?? ts.data?.next_6_hours ?? {};
    const day = londonDate(ts.time);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push({
      temp: inst.air_temperature ?? null, wind: inst.wind_speed ?? null,
      gust: inst.wind_speed_of_gust ?? null, dir: inst.wind_from_direction ?? null,
      cloud: inst.cloud_area_fraction ?? null, pmsl: inst.air_pressure_at_sea_level ?? null,
      precip: nxt?.details?.precipitation_amount ?? null, hours: one ? 1 : 6,
    });
  }
  const out: MetDay[] = [];
  for (const day of [...byDay.keys()].sort()) {
    const ss = byDay.get(day)!;
    const vals = (k: string) => ss.map((s) => s[k]).filter((v): v is number => v != null);
    const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
    const temps = vals('temp'), winds = vals('wind'), clouds = vals('cloud'), pm = vals('pmsl');
    const gusts = vals('gust');
    const pmsl = pm.length ? round1(mean(pm)) : null;
    out.push({
      date: day,
      temp_max_c: temps.length ? Math.max(...temps) : null,
      temp_min_c: temps.length ? Math.min(...temps) : null,
      temp_avg_c: temps.length ? round1(mean(temps)) : null,
      precip_mm: round1(vals('precip').reduce((p, q) => p + q, 0)),
      wind_max_ms: winds.length ? Math.max(...winds) : null,
      wind_mean_ms: winds.length ? round1(mean(winds)) : null,
      gust_max_ms: gusts.length ? Math.max(...gusts) : null,
      wind_direction_deg: dominantDir(ss.filter((s) => s.dir != null && s.wind)
        .map((s) => [s.dir as number, s.wind as number])),
      cloud_pct: clouds.length ? Math.round(mean(clouds)) : null,
      pressure_msl_hpa: pmsl,
      pressure_surface_hpa: pmsl == null ? null : round1(pmsl * Math.exp(-altM / 8434)),
      hours_covered: ss.reduce((p, s) => p + Math.min(s.hours as number, 24), 0),
    });
  }
  return out;
}

/**
 * The days to show from `today` on. A final day with under 12 hours of forecast is dropped (MET's
 * range ends part-way through a day, and one 6-hour step would read as that day's whole range).
 * A date past the last day is absent, never invented (the 306 rule).
 */
export function forecastDays(raw: Raw, today: string): MetDay[] {
  const days = dailyFromMet(raw).filter((d) => d.date >= today);
  const last = days[days.length - 1];
  if (last && last.date !== today && last.hours_covered < 12) days.pop();
  return days;
}
