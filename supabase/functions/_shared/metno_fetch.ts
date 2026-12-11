// Prompt 310 — the one way any function asks MET Norway (metno.ts holds MET's rules and is
// master's file, never edited here). Every answer is kept in metno_cache until MET's own Expires;
// after that it is revalidated with If-Modified-Since. MET is free, so there is no per-user cap.
// No Deno use in getMetWith or the step helpers: the tests import this file.
import { londonOffsetMinutes, metnoKey, metnoRequest } from "./metno.ts";

export const MET_DEFAULT_TTL_MS = 30 * 60_000;   // when MET sends no usable Expires
export const MET_MAX_STALE_MS = 24 * 3_600_000;  // an older body is never served
export const MET_TIMEOUT_MS = 10_000;

export type MetSource = "cache" | "live" | "stale";
// deno-lint-ignore no-explicit-any
export interface MetResult { raw: any; source: MetSource }
export interface MetRow { expires_at: string; last_modified: string | null; body: unknown; fetched_at: string }
export interface MetStore {
  read(key: string): Promise<MetRow | null>;
  write(key: string, row: MetRow): Promise<void>;
}
export interface MetHttpAnswer { status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }
export interface MetDeps {
  store: MetStore;
  fetch(url: string, init: { headers: Record<string, string>; signal?: AbortSignal }): Promise<MetHttpAnswer>;
  now(): number;
}

function expiryMs(header: string | null, now: number): number {
  const t = header ? Date.parse(header) : NaN;
  return Number.isFinite(t) && t > now ? t : now + MET_DEFAULT_TTL_MS;
}

export async function getMetWith(deps: MetDeps, lat: number, lon: number): Promise<MetResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const key = metnoKey(lat, lon);
  const now = deps.now();
  const row = await deps.store.read(key);
  if (row && Date.parse(row.expires_at) > now) return { raw: row.body, source: "cache" };

  const stale = (why: string): MetResult | null => {
    console.error(`MET Norway: ${why}`);
    const age = row ? now - Date.parse(row.fetched_at) : Infinity;
    return row && age < MET_MAX_STALE_MS ? { raw: row.body, source: "stale" } : null;
  };

  const req = metnoRequest(lat, lon, row?.last_modified);
  let res: MetHttpAnswer;
  try {
    res = await deps.fetch(req.url, { headers: req.headers, signal: AbortSignal.timeout(MET_TIMEOUT_MS) });
  } catch (e) {
    return stale(`no answer (${(e as Error)?.name ?? "error"})`);
  }
  const nowIso = new Date(now).toISOString();
  const expires_at = new Date(expiryMs(res.headers.get("expires"), now)).toISOString();
  if (res.status === 304 && row) {
    await deps.store.write(key, { ...row, expires_at, fetched_at: nowIso });
    return { raw: row.body, source: "cache" };
  }
  if (res.status !== 200) return stale(`HTTP ${res.status}`);
  let body: unknown;
  try { body = await res.json(); } catch (_e) { return stale("unreadable answer"); }
  // deno-lint-ignore no-explicit-any
  if (!Array.isArray((body as any)?.properties?.timeseries)) return stale("answer without a time series");
  await deps.store.write(key, { expires_at, last_modified: res.headers.get("last-modified"), body, fetched_at: nowIso });
  return { raw: body, source: "live" };
}

/** metno_cache through the service-role client. A failed read is logged and counts as no row. */
// deno-lint-ignore no-explicit-any
export function metStore(admin: any): MetStore {
  return {
    async read(key) {
      const { data, error } = await admin.from("metno_cache")
        .select("expires_at, last_modified, body, fetched_at").eq("key", key).maybeSingle();
      if (error) { console.error("metno_cache read failed:", error.message); return null; }
      return data ?? null;
    },
    async write(key, row) {
      const { error } = await admin.from("metno_cache").upsert({ key, ...row }, { onConflict: "key" });
      if (error) console.error("metno_cache write failed:", error.message);
    },
  };
}

// deno-lint-ignore no-explicit-any
export function getMet(admin: any, lat: number, lon: number): Promise<MetResult | null> {
  return getMetWith({
    store: metStore(admin),
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
  }, lat, lon);
}

// ---------------------------------------------------------------- one time step

export interface MetStep {
  time: string;                     // the step's instant, UTC
  temp_c: number | null;
  wind_ms: number | null;
  wind_dir_deg: number | null;
  cloud_pct: number | null;
  pressure_hpa: number | null;      // at sea level
  humidity_pct: number | null;
  precip_mm_hr: number;             // the next hour's rain (a 6-hour figure is divided by 6)
  precip_prob_pct: number | null;
  conditions: string | null;        // MET's symbol code in words
}

/** "lightrainshowers_day" -> "light rain showers". */
export function symbolWords(code: unknown): string | null {
  if (typeof code !== "string" || !code) return null;
  const s = code.replace(/_(day|night|polartwilight)$/, "");
  const fixed: Record<string, string> = { clearsky: "clear sky", partlycloudy: "partly cloudy" };
  if (fixed[s]) return fixed[s];
  return s.replace(/^lights(?=s)/, "light").replace(/^(light|heavy)/, "$1 ")
    .replace(/showers/, " showers").replace(/and/, " and ").replace(/\s+/g, " ").trim();
}

/** The step nearest to an instant, or null when the nearest is further than maxGapMs away. */
// deno-lint-ignore no-explicit-any
export function metStepAt(raw: any, atMs: number, maxGapMs: number): MetStep | null {
  // deno-lint-ignore no-explicit-any
  let best: any = null;
  let gap = Infinity;
  for (const ts of raw?.properties?.timeseries ?? []) {
    const g = Math.abs(Date.parse(ts.time) - atMs);
    if (g < gap) { gap = g; best = ts; }
  }
  if (!best || gap > maxGapMs) return null;
  const d = best.data?.instant?.details ?? {};
  const one = best.data?.next_1_hours, six = best.data?.next_6_hours;
  const amount = one?.details?.precipitation_amount;
  const amount6 = six?.details?.precipitation_amount;
  const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return {
    time: best.time,
    temp_c: num(d.air_temperature),
    wind_ms: num(d.wind_speed),
    wind_dir_deg: num(d.wind_from_direction),
    cloud_pct: num(d.cloud_area_fraction),
    pressure_hpa: num(d.air_pressure_at_sea_level),
    humidity_pct: num(d.relative_humidity),
    precip_mm_hr: num(amount) ?? (num(amount6) == null ? 0 : Math.round((amount6 / 6) * 100) / 100),
    precip_prob_pct: num(one?.details?.probability_of_precipitation) ?? num(six?.details?.probability_of_precipitation),
    conditions: symbolWords(one?.summary?.symbol_code ?? six?.summary?.symbol_code ?? best.data?.next_12_hours?.summary?.symbol_code),
  };
}

/** 12:00 on the London clock for a YYYY-MM-DD date, as an instant. */
export function londonNoonMs(date: string): number {
  const utcNoon = Date.parse(`${date}T12:00:00Z`);
  return utcNoon - londonOffsetMinutes(utcNoon) * 60_000;
}

export const MS_TO_MPH = 2.237;
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export function compass16(deg: number | null | undefined): string {
  if (deg == null || !Number.isFinite(deg)) return "";
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}
