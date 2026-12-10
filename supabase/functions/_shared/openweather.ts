// Prompt 304 Task F — the one way any function asks OpenWeather.
// Each answer is kept for 30 minutes per (endpoint, lat, lon to 2 decimals); only a call that
// really goes out counts against the caller's daily cap. No Deno use: the tests import this file.

export const OWM_CACHE_MINUTES = 30;
export const OWM_DAILY_CAP = 200;          // uncached calls per user per UTC day
export const OWM_MAX_STALE_HOURS = 6;      // an older answer is not served, even over the cap
export const OWM_QUOTA_NAME = "openweather";

export type OwmEndpoint = "forecast" | "weather";
export interface OwmKey { endpoint: OwmEndpoint; lat: number; lon: number }
export interface OwmCached { payload: unknown; fetched_at: string }
export type OwmSource = "cache" | "live" | "stale" | "capped" | "error";
// deno-lint-ignore no-explicit-any
export interface OwmResult { data: any | null; source: OwmSource; status?: number }

export interface OwmDeps {
  now(): number;
  readCache(key: OwmKey): Promise<OwmCached | null>;
  writeCache(key: OwmKey, payload: unknown): Promise<void>;
  /** True when this user may make one more uncached call today (counted atomically). */
  consume(userId: string): Promise<boolean>;
  fetchJson(key: OwmKey): Promise<{ ok: boolean; status: number; body: unknown }>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function owmCacheKey(endpoint: OwmEndpoint, lat: number, lon: number): OwmKey {
  return { endpoint, lat: round2(lat), lon: round2(lon) };
}

function ageMs(c: OwmCached, now: number): number {
  const t = Date.parse(c.fetched_at);
  return Number.isFinite(t) ? now - t : Infinity;
}

/**
 * userId null = a server-side caller with no angler behind it (no cap).
 * "cache" and "live" are current; "stale" is an older answer served because the cap was hit or
 * OpenWeather failed; "capped" and "error" carry no data.
 */
export async function getOpenWeather(
  deps: OwmDeps, userId: string | null, endpoint: OwmEndpoint, lat: number, lon: number,
): Promise<OwmResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { data: null, source: "error", status: 400 };
  const key = owmCacheKey(endpoint, lat, lon);
  const now = deps.now();
  let cached: OwmCached | null = null;
  try { cached = await deps.readCache(key); } catch (_e) { cached = null; }
  if (cached && ageMs(cached, now) < OWM_CACHE_MINUTES * 60_000) return { data: cached.payload, source: "cache" };
  const stale = cached && ageMs(cached, now) < OWM_MAX_STALE_HOURS * 3_600_000 ? cached.payload : null;

  if (userId && !(await deps.consume(userId))) {
    return stale ? { data: stale, source: "stale" } : { data: null, source: "capped", status: 429 };
  }
  let res: { ok: boolean; status: number; body: unknown };
  try { res = await deps.fetchJson(key); } catch (_e) { res = { ok: false, status: 502, body: null }; }
  if (!res.ok || res.body == null) {
    return stale ? { data: stale, source: "stale", status: res.status } : { data: null, source: "error", status: res.status };
  }
  try { await deps.writeCache(key, res.body); } catch (_e) { /* a failed save only costs the next call */ }
  return { data: res.body, source: "live" };
}

/** The real thing: service-role client + API key. Never logs the key or the URL. */
// deno-lint-ignore no-explicit-any
export function owmDeps(admin: any, apiKey: string): OwmDeps {
  return {
    now: () => Date.now(),
    async readCache(key) {
      const { data, error } = await admin.from("openweather_cache").select("payload, fetched_at")
        .eq("endpoint", key.endpoint).eq("lat", key.lat).eq("lon", key.lon).maybeSingle();
      if (error) { console.error("openweather_cache read failed:", error.message); return null; }
      return data ?? null;
    },
    async writeCache(key, payload) {
      const nowIso = new Date().toISOString();
      const { error } = await admin.from("openweather_cache")
        .upsert({ ...key, payload, fetched_at: nowIso }, { onConflict: "endpoint,lat,lon" });
      if (error) console.error("openweather_cache write failed:", error.message);
      // Keep the table small: nothing older than a day is ever served.
      await admin.from("openweather_cache").delete().lt("fetched_at", new Date(Date.now() - 86_400_000).toISOString());
    },
    async consume(userId) {
      const { data, error } = await admin.rpc("consume_ai_quota", { p_user: userId, p_function: OWM_QUOTA_NAME, p_limit: OWM_DAILY_CAP });
      if (error) { console.error("openweather quota rpc failed:", error.message); return false; } // fail closed
      return data === true;
    },
    async fetchJson(key) {
      const url = `https://api.openweathermap.org/data/2.5/${key.endpoint}?lat=${key.lat}&lon=${key.lon}&units=metric&appid=${apiKey}`;
      const res = await fetch(url);
      let body: unknown = null;
      try { body = await res.json(); } catch (_e) { body = null; }
      if (!res.ok) console.error(`OpenWeather ${key.endpoint} HTTP ${res.status}`);
      return { ok: res.ok, status: res.status, body };
    },
  };
}
