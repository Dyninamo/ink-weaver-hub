// 331: the test forecasts, and both deployed handlers run whole with stub clients.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { testAdviceForecast, testConditions, testForecastAnswer } from "./test_forecast.ts";
import type { TestWeather } from "./test_inputs.ts";

const weather: TestWeather = {
  temp_max_c: 14, temp_min_c: 7, wind_mean_ms: 4, wind_max_ms: 7, wind_direction_deg: 225,
  pressure_hpa: 1008, precip_mm: 2.4, cloud_cover_pct: 80,
};

Deno.test("331 test forecast: one day, its figures, the next day beyond, and the marker", () => {
  const a = testForecastAnswer(weather, "2027-09-30", "2026-12-30", { source: "stored", label: "autumn" });
  assertEquals(a, {
    credit: "Weather data from MET Norway",
    days: [{
      date: "2027-09-30", temp_max_c: 14, temp_min_c: 7, temp_avg_c: 10.5, precip_mm: 2.4,
      wind_max_ms: 7, wind_mean_ms: 4, gust_max_ms: null, wind_direction_deg: 225, cloud_pct: 80,
      pressure_msl_hpa: 1008, pressure_surface_hpa: null, hours_covered: null,
    }],
    beyond_from: "2027-10-01",
    test_inputs: { source: "stored", label: "autumn", date: "2027-09-30", weather: true, river: false },
    temperature: 11, windSpeed: 9, windDirection: "SW", conditions: "rain", precipitation: 2.4,
    precipitationProbability: null, humidity: null, pressure: 1008, cached: false,
  });
  const noDate = testForecastAnswer(weather, null, "2026-12-31", { source: "request", label: null });
  assertEquals(noDate.days[0].date, "2026-12-31");
  assertEquals(noDate.beyond_from, "2027-01-01");
  assert(!("temperature" in noDate));
});

Deno.test("331 the four conditions, at their limits", () => {
  const c = (precip_mm: number, cloud_cover_pct?: number) => testConditions({ ...weather, precip_mm, cloud_cover_pct });
  assertEquals([c(1, 0), c(0.9, 70), c(0, 20), c(0, 21), c(0, 69), c(0)],
    ["rain", "cloudy", "clear", "partly cloudy", "partly cloudy", "partly cloudy"]);
});

Deno.test("331 advice forecast: mph, compass, rain per hour, source", () => {
  assertEquals(testAdviceForecast(weather), {
    temp: 10.5, wind_speed_ms: 4, wind_speed_mph: 8.9, wind_dir: "SW", precip_mm_hr: 2.4 / 24,
    pressure: 1008, humidity: 75, conditions: "rain", is_historical: false, source: "test",
  });
  assertEquals(testAdviceForecast({ ...weather, wind_direction_deg: undefined }).wind_dir, "W");
  assertEquals(testAdviceForecast({ ...weather, wind_direction_deg: 0 }).wind_dir, "N");
});

// ---------------------------------------------------------------- the deployed handlers

// deno-lint-ignore no-explicit-any
type Any = any;
interface World { test: boolean; stored: Any; admin: boolean; met: number; claude: number; quota: number; inserts: string[] }
const g = globalThis as Any;

function table(w: World, name: string) {
  const rows: Any = {
    test_fixtures: w.test ? { id: "uid" } : null,
    advice_test_inputs: w.stored,
    venues_new: [{ venue_id: "V1", name: "Test Water", latitude: 52, longitude: -1, water_type_id: 1, level: "water", river_name: null, lifecycle: "active" }],
    reports_enriched: [{ venue: "Test Water", date: "2026-01-02", year: 2026, rod_average: 3, methods: ["Buzzer"], flies: ["Diawl Bach"], t_mean_week: 6, wind_speed_mean_week: 4, precip_total_mm_week: 5, pressure_mean_week: 1010, humidity_mean_week: 80 }],
  };
  const data = name in rows ? rows[name] : [];
  const one = Array.isArray(data) ? data[0] ?? null : data;
  const q: Any = new Proxy({}, { get(_t, k) {
    if (k === "then") return (ok: Any) => ok({ data, error: null });
    if (k === "maybeSingle" || k === "single") return () => Promise.resolve({ data: one, error: null });
    if (k === "insert" || k === "upsert" || k === "update" || k === "delete") return () => { w.inserts.push(name); return q; };
    return () => q;
  } });
  return q;
}

/** The handler of a deployed index.ts, with only its outside services replaced. */
async function handlerOf(fn: string) {
  const url = new URL(`../${fn}/index.ts`, import.meta.url);
  const stubbed: Record<string, string> = {
    serve: "(h) => { globalThis.__h331 = h; }",
    createClient: "() => ({ from: (t) => globalThis.__table331(t), rpc: async () => ({ data: [], error: null }) })",
    requireUser: "async () => ({ user: { id: 'uid', email: 'a@b.c' } })",
    requireEnv: "() => 'x'",
    getMet: "async () => globalThis.__met331()",
    callAnthropic: "async () => { globalThis.__w331.claude++; return { text: 'Claude text' }; }",
    consumeAiQuota: "async () => { globalThis.__w331.quota++; return true; }",
    isAdminEmail: "async () => globalThis.__w331.admin",
    pickUsableVenue: "async (_a, rows) => rows?.[0] ?? null",
  };
  let src = await Deno.readTextFile(url);
  const seen: string[] = [];
  src = src.replace(/^import \{([^}]*)\} from ['"]([^'"]+)['"];?$/gm, (_m, names: string, from: string) => {
    const keep = names.split(",").map((n) => n.trim()).filter((n) => n && !(n in stubbed && seen.push(n)));
    const path = from.startsWith(".") ? new URL(from, url).href : from;
    return keep.length ? `import { ${keep.join(", ")} } from ${JSON.stringify(path)};` : "";
  });
  src = src.replace(/^import type \{([^}]*)\} from ['"](\.[^'"]+)['"];?$/gm, (_m, n, from) => `import type {${n}} from ${JSON.stringify(new URL(from, url).href)};`);
  src = seen.map((n) => `const ${n}: any = ${stubbed[n]};`).join("\n") + "\n" + src;
  await import(`data:application/typescript;base64,${btoa(unescape(encodeURIComponent(src)))}`);
  return g.__h331 as (r: Request) => Promise<Response>;
}
const forecastFn = await handlerOf("get-weather-forecast");
const adviceFn = await handlerOf("get-ai-advice-v2");

const today = new Date().toISOString().slice(0, 10);
const plus = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
const metBody = { geometry: { coordinates: [-1, 52, 50] }, properties: { timeseries: Array.from({ length: 120 }, (_x, i) => ({
  time: new Date(Date.parse(today) + i * 3_600_000).toISOString(),
  data: { instant: { details: { air_temperature: 3, wind_speed: 2, wind_from_direction: 90, cloud_area_fraction: 50, air_pressure_at_sea_level: 1020, relative_humidity: 90 } },
    next_1_hours: { summary: { symbol_code: "cloudy" }, details: { precipitation_amount: 0 } } },
})) } };

async function run(fn: (r: Request) => Promise<Response>, body: unknown, opts: Partial<World> = {}) {
  const w: World = { test: false, stored: null, admin: false, met: 0, claude: 0, quota: 0, inserts: [], ...opts };
  g.__w331 = w;
  g.__table331 = (t: string) => table(w, t);
  g.__met331 = () => { w.met++; return { raw: metBody, source: "live" }; };
  const res = await fn(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), w };
}
const free = (w: World) => assertEquals([w.claude, w.quota, w.inserts], [0, 0, []]);
const fields = { test_date: "2027-09-15", test_weather: weather, test_river: "nonsense" };

Deno.test("331 get-weather-forecast: test weather on a far date never asks MET", async () => {
  for (const [body, stored] of [
    [{ venue_id: "V1", test_date: "2027-09-15", test_weather: weather }, null],
    [{ venue_id: "V1" }, { active: true, label: "s", test_date: "2027-09-15", test_weather: weather }],
  ]) {
    const r = await run(forecastFn, body, { test: true, stored });
    assertEquals(r.status, 200);
    assertEquals([r.w.met, r.body.days.length, r.body.days[0].date, r.body.temperature, r.body.test_inputs.weather], [0, 1, "2027-09-15", 11, true]);
  }
});

Deno.test("331 get-weather-forecast: a test date alone gets MET or the beyond answer", async () => {
  const near = await run(forecastFn, { venue_id: "V1", test_date: plus(2) }, { test: true });
  assertEquals([near.w.met, near.body.temperature, near.body.test_inputs.weather], [1, 3, false]);
  const far = await run(forecastFn, { venue_id: "V1", test_date: "2027-09-15" }, { test: true });
  assertEquals([far.w.met, far.body.available, far.body.reason], [1, false, "beyond_forecast_range"]);
});

Deno.test("331 a real caller's test fields change nothing in either function", async () => {
  const f = { venue_id: "V1", date: plus(1) };
  const a = await run(forecastFn, { ...f, ...fields }), b = await run(forecastFn, f);
  assertEquals([a.status, a.body, a.w.met], [200, b.body, 1]);
  const v = { venue_name: "Test Water", target_date: plus(1), user_id: "uid", debug: true };
  const c = await run(adviceFn, { ...v, ...fields }), d = await run(adviceFn, v);
  assertEquals([c.status, c.body, c.w.met, c.w.claude, c.w.quota, c.w.inserts], [200, d.body, 1, 1, 1, ["queries"]]);
  assertEquals(c.body.weather.temp, 3);
});

Deno.test("331 get-ai-advice-v2: test inputs give the computed sections, with nothing paid or saved", async () => {
  const base = { venue_name: "Test Water", target_date: plus(1), user_id: "uid", debug: true };
  const r = await run(adviceFn, { ...base, test_date: "2027-01-05", test_weather: weather }, { test: true });
  assertEquals(r.status, 200);
  free(r.w);
  assertEquals([r.w.met, r.body.advice, r.body.queryId, r.body.weather.source, r.body.debug.forecast_used.source], [0, null, null, "test", "test"]);
  assertEquals(r.body.prediction.flies[0].fly, "Diawl Bach");
  assertEquals(r.body.debug.target_week, 1);
  assertEquals(r.body.test_inputs, { source: "request", label: null, date: "2027-01-05", weather: true, river: false });
  const dateOnly = await run(adviceFn, { ...base, test_date: plus(2) }, { test: true });
  free(dateOnly.w);
  assertEquals([dateOnly.w.met, dateOnly.body.weather.temp], [1, 3]);
});

Deno.test("331 get-ai-advice-v2: an admin override wins over test weather, still nothing paid", async () => {
  const r = await run(adviceFn, { venue_name: "Test Water", target_date: plus(1), test_weather: weather, forecast_override: { temp: 21 } }, { test: true, admin: true });
  free(r.w);
  assertEquals([r.body.weather.temp, r.body.weather.source, r.body.test_inputs.weather], [21, undefined, false]);
});

Deno.test("331 Home: computed parts for test inputs; the paid answer is unchanged otherwise", async () => {
  const home = { venue_name: "__home__", target_date: plus(1), user_id: "uid", water_type_override: "stillwater" };
  const t = await run(adviceFn, home, { test: true, stored: { active: true, label: "s", test_weather: weather } });
  assertEquals(t.status, 200);
  free(t.w);
  assertEquals([t.body.advice, t.body.ai_generated, t.body.weather.temp, t.body.weather.source, t.body.test_inputs.source], [null, false, 10.5, "test", "stored"]);
  assertEquals(t.body.prediction.flies[0].fly, "Diawl Bach");
  const real = await run(adviceFn, home);
  assertEquals([real.w.claude, real.w.quota, real.w.inserts, real.body.advice, real.body.weather.is_historical, "test_inputs" in real.body], [1, 1, ["queries"], "Claude text", true, false]);
});

Deno.test("331 invalid test inputs from a test login are a 400 with the reason", async () => {
  const bad = { test_weather: { ...weather, temp_max_c: 99 } };
  for (const [fn, body] of [[forecastFn, { venue_id: "V1" }], [adviceFn, { venue_name: "Test Water", target_date: today }]] as const) {
    const r = await run(fn, { ...body, ...bad }, { test: true });
    assertEquals([r.status, r.body.error], [400, "test_weather.temp_max_c must be a finite number in -30..45"]);
    free(r.w);
  }
});
