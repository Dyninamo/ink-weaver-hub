// 330: fixture-only scenario inputs. Validators have no runtime or network dependencies.
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
export interface TestWeather {
  temp_max_c: number; temp_min_c: number; wind_mean_ms: number; wind_max_ms: number;
  pressure_hpa: number; precip_mm: number; wind_direction_deg?: number; cloud_cover_pct?: number;
  past_air_mean_c?: number; precip_series?: number[];
}
export interface TestRiver {
  gauge_band: 'low' | 'normal' | 'up' | 'high' | 'spate'; trend: 'rising' | 'falling' | 'steady';
  recent_rain_mm_7d: number | null; days_since_rain: number | null;
  forecast_rain_mm_ahead: number | null; horizon_days: number;
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const finite = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
function shape(x: unknown, keys: string[]): string | null {
  if (!object(x)) return 'must be an object';
  try { if (new TextEncoder().encode(JSON.stringify(x)).length > 2048) return 'exceeds 2 KB'; }
  catch { return 'must be JSON'; }
  const unknown = Object.keys(x).find(k => !keys.includes(k));
  return unknown ? `unknown key ${unknown}` : null;
}
export function validateTestWeather(x: unknown): Result<TestWeather> {
  const ranges: Record<string, [number, number]> = {
    temp_max_c: [-30,45], temp_min_c: [-30,45], wind_mean_ms: [0,60], wind_max_ms: [0,60],
    pressure_hpa: [900,1080], precip_mm: [0,300], wind_direction_deg: [0,360], cloud_cover_pct: [0,100], past_air_mean_c: [-30,45],
  };
  const error = shape(x, [...Object.keys(ranges), 'precip_series']);
  if (error) return { ok: false, error: `test_weather: ${error}` };
  const row = x as Record<string, unknown>;
  for (const [key, [lo,hi]] of Object.entries(ranges)) {
    if (['wind_direction_deg','cloud_cover_pct','past_air_mean_c'].includes(key) && row[key] === undefined) continue;
    if (!finite(row[key],lo,hi)) return { ok: false, error: `test_weather.${key} must be a finite number in ${lo}..${hi}` };
  }
  if (Number(row.temp_min_c) > Number(row.temp_max_c)) return { ok: false, error: 'test_weather.temp_min_c must be <= temp_max_c' };
  if (Number(row.wind_mean_ms) > Number(row.wind_max_ms)) return { ok: false, error: 'test_weather.wind_mean_ms must be <= wind_max_ms' };
  if (row.precip_series !== undefined && (!Array.isArray(row.precip_series) || row.precip_series.length < 1 || row.precip_series.length > 14 || !row.precip_series.every(n => finite(n,0,300)) || row.precip_series.at(-1) !== row.precip_mm))
    return { ok: false, error: 'test_weather.precip_series must have 1..14 finite numbers in 0..300, ending with precip_mm' };
  return { ok: true, value: { ...row } as unknown as TestWeather };
}
export function validateTestRiver(x: unknown): Result<TestRiver> {
  const error = shape(x, ['gauge_band','trend','recent_rain_mm_7d','days_since_rain','forecast_rain_mm_ahead','horizon_days']);
  if (error) return { ok: false, error: `test_river: ${error}` };
  const r = x as Record<string, unknown>;
  if (typeof r.gauge_band !== 'string' || !['low','normal','up','high','spate'].includes(r.gauge_band)) return { ok: false, error: 'test_river.gauge_band must be low|normal|up|high|spate' };
  if (typeof r.trend !== 'string' || !['rising','falling','steady'].includes(r.trend)) return { ok: false, error: 'test_river.trend must be rising|falling|steady' };
  for (const [k,hi] of [['recent_rain_mm_7d',500],['days_since_rain',60],['forecast_rain_mm_ahead',500],['horizon_days',16]] as const)
    if (r[k] != null && !finite(r[k],0,hi)) return { ok: false, error: `test_river.${k} must be a finite number in 0..${hi}` };
  return { ok: true, value: { gauge_band: r.gauge_band, trend: r.trend, recent_rain_mm_7d: r.recent_rain_mm_7d ?? null, days_since_rain: r.days_since_rain ?? null, forecast_rain_mm_ahead: r.forecast_rain_mm_ahead ?? null, horizon_days: r.horizon_days ?? 1 } as TestRiver };
}
export function validateTestDate(x: unknown): Result<string> {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || x < '2020-01-01' || x > '2030-12-31' || !Number.isFinite(Date.parse(x)) || new Date(x).toISOString().slice(0,10) !== x)
    return { ok: false, error: 'test_date must be a valid YYYY-MM-DD in 2020-01-01..2030-12-31' };
  return { ok: true, value: x };
}
export class TestInputError extends Error {}
// deno-lint-ignore no-explicit-any
export async function isTestLogin(admin: any, uid: string): Promise<boolean> {
  try {
    const { data, error } = await admin.from('test_fixtures').select('id').eq('kind','user').eq('id',uid).maybeSingle();
    if (error) throw error;
    return !!data;
  } catch (e) { console.warn('test_fixtures lookup failed', e); return false; }
}
export interface TestInputs { test_date?: string; test_weather?: TestWeather; test_river?: TestRiver; source: 'request' | 'stored' | 'mixed'; label: string | null }
// knownTest lets the advice handler reuse its single fixture lookup for quota selection.
// deno-lint-ignore no-explicit-any
export async function resolveTestInputs(admin: any, uid: string, body: Record<string, unknown>, knownTest?: boolean): Promise<TestInputs | null> {
  if (!(knownTest ?? await isTestLogin(admin,uid))) return null;
  const { data, error } = await admin.from('advice_test_inputs').select('active,label,test_date,test_weather,test_river').eq('user_id',uid).maybeSingle();
  if (error) throw new TestInputError('Stored test inputs could not be read');
  const stored = data?.active === true ? data : null;
  const out: TestInputs = { source: 'request', label: stored?.label ?? null };
  const sources = new Set<string>();
  for (const key of ['test_date','test_weather','test_river'] as const) {
    const own = Object.prototype.hasOwnProperty.call(body,key);
    const value = own ? body[key] : stored?.[key];
    if (value == null) continue;
    const parsed = key === 'test_date' ? validateTestDate(value) : key === 'test_weather' ? validateTestWeather(value) : validateTestRiver(value);
    if (!parsed.ok) throw new TestInputError(parsed.error);
    Object.assign(out, { [key]: parsed.value });
    sources.add(own ? 'request' : 'stored');
  }
  if (!sources.size) return null;
  out.source = sources.size > 1 ? 'mixed' : sources.has('request') ? 'request' : 'stored';
  return out;
}
