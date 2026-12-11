// Prompt 310 — metno.ts (master's file, never edited here) against master's recorded cases, and
// getMet's cache rules with a fake fetch.
// Run: deno test --allow-read supabase/functions/_shared/metno.test.ts
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { dailyFromMet, forecastDays } from "./metno.ts";
import { getMetWith, metStepAt, symbolWords, type MetDeps, type MetRow } from "./metno_fetch.ts";
import { forecastAnswer } from "../get-weather-forecast/answer.ts";

// deno-lint-ignore no-explicit-any
type Case = { name: string; lat: number; lon: number; raw: any; expected_days: Array<Record<string, number | string | null>> };
const cases = (JSON.parse(await Deno.readTextFile(new URL("./metno_cases.json", import.meta.url))).cases) as Case[];

const near = (a: number | null, b: unknown, tol: number) =>
  (a == null && b == null) || (a != null && typeof b === "number" && Math.abs(a - b) <= tol + 1e-9);

Deno.test("dailyFromMet gives master's daily figures for every recorded answer", () => {
  assert(cases.length >= 2);
  for (const c of cases) {
    const days = dailyFromMet(c.raw);
    assertEquals(days.map((d) => d.date), c.expected_days.map((e) => e.date), c.name);
    days.forEach((d, i) => {
      const e = c.expected_days[i];
      const at = `${c.name} ${d.date}`;
      assertEquals(d.temp_max_c, e.temperature_2m_max, at);
      assertEquals(d.temp_min_c, e.temperature_2m_min, at);
      assertEquals(d.wind_max_ms, e.wind_speed_10m_max, at);
      assertEquals(d.gust_max_ms, e.wind_gusts_10m_max, at);
      assertEquals(d.hours_covered, e._hours_covered, at);
      assert(near(d.temp_avg_c, e.temperature_2m_mean, 0.1), `${at} temp mean`);
      assert(near(d.precip_mm, e.precipitation_sum, 0.1), `${at} rain`);
      assert(near(d.wind_mean_ms, e.wind_speed_10m_mean, 0.1), `${at} wind mean`);
      assert(near(d.cloud_pct, e.cloud_cover_mean, 0.1), `${at} cloud`);
      assert(near(d.pressure_msl_hpa, e.pressure_msl_mean, 0.1), `${at} pressure`);
      assert(near(d.pressure_surface_hpa, e.surface_pressure_mean, 0.1), `${at} surface pressure`);
      const dd = d.wind_direction_deg, ed = e.wind_direction_10m_dominant;
      assert((dd == null && ed == null) || (dd != null && typeof ed === "number"
        && Math.min(Math.abs(dd - ed), 360 - Math.abs(dd - ed)) <= 1), `${at} direction`);
    });
  }
});

// ---- getMet -------------------------------------------------------------------------------
const NOW = Date.parse("2026-12-11T12:00:00Z");
const BODY = { properties: { timeseries: [{ time: "2026-12-11T12:00:00Z", data: { instant: { details: { air_temperature: 5 } } } }] } };
function fake(row: MetRow | null, answer: { status: number; headers?: Record<string, string>; body?: unknown } | "timeout") {
  const store = new Map<string, MetRow>();
  if (row) store.set("52.2965,-0.3134", row);
  const sent: Array<Record<string, string>> = [];
  const deps: MetDeps = {
    now: () => NOW,
    store: { read: (k) => Promise.resolve(store.get(k) ?? null), write: (k, r) => { store.set(k, r); return Promise.resolve(); } },
    fetch: (_url, init) => {
      sent.push(init.headers);
      if (answer === "timeout") return Promise.reject(new DOMException("timed out", "TimeoutError"));
      const h = Object.fromEntries(Object.entries(answer.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
      return Promise.resolve({ status: answer.status, headers: { get: (n: string) => h[n.toLowerCase()] ?? null }, json: () => Promise.resolve(answer.body) });
    },
  };
  return { deps, store, sent };
}
const expired = (ageHours: number): MetRow => ({
  expires_at: new Date(NOW - 60_000).toISOString(), last_modified: "Fri, 11 Dec 2026 09:20:04 GMT",
  body: { old: true }, fetched_at: new Date(NOW - ageHours * 3_600_000).toISOString(),
});

Deno.test("getMet: an unexpired row is served without a call", async () => {
  const f = fake({ ...expired(1), expires_at: new Date(NOW + 60_000).toISOString() }, { status: 500 });
  assertEquals(await getMetWith(f.deps, 52.29654, -0.31341), { raw: { old: true }, source: "cache" });
  assertEquals(f.sent.length, 0);
});
Deno.test("getMet 200: stores the body, Expires and Last-Modified", async () => {
  const f = fake(null, { status: 200, body: BODY, headers: { Expires: "Fri, 11 Dec 2026 12:31:00 GMT", "Last-Modified": "Fri, 11 Dec 2026 11:58:00 GMT" } });
  assertEquals(await getMetWith(f.deps, 52.2965, -0.3134), { raw: BODY, source: "live" });
  const row = f.store.get("52.2965,-0.3134")!;
  assertEquals(row.expires_at, "2026-12-11T12:31:00.000Z");
  assertEquals(row.last_modified, "Fri, 11 Dec 2026 11:58:00 GMT");
  assert(f.sent[0]["User-Agent"].startsWith("ItsCatching/"));
});
Deno.test("getMet 200 without Expires: 30 minutes", async () => {
  const f = fake(null, { status: 200, body: BODY });
  await getMetWith(f.deps, 52.2965, -0.3134);
  assertEquals(f.store.get("52.2965,-0.3134")!.expires_at, new Date(NOW + 30 * 60_000).toISOString());
});
Deno.test("getMet 304: keeps the body, stores the new Expires, and asked with If-Modified-Since", async () => {
  const f = fake(expired(2), { status: 304, headers: { Expires: "Fri, 11 Dec 2026 12:40:00 GMT" } });
  assertEquals(await getMetWith(f.deps, 52.2965, -0.3134), { raw: { old: true }, source: "cache" });
  assertEquals(f.sent[0]["If-Modified-Since"], "Fri, 11 Dec 2026 09:20:04 GMT");
  const row = f.store.get("52.2965,-0.3134")!;
  assertEquals([row.expires_at, row.body], ["2026-12-11T12:40:00.000Z", { old: true }]);
});
Deno.test("getMet 500 with a body under 24 hours old: stale", async () => {
  const f = fake(expired(23), { status: 500 });
  assertEquals(await getMetWith(f.deps, 52.2965, -0.3134), { raw: { old: true }, source: "stale" });
});
Deno.test("getMet 500 without a cache row, with one over 24 hours old, and a timeout: null", async () => {
  assertEquals(await getMetWith(fake(null, { status: 500 }).deps, 52.2965, -0.3134), null);
  assertEquals(await getMetWith(fake(expired(25), { status: 500 }).deps, 52.2965, -0.3134), null);
  assertEquals(await getMetWith(fake(null, "timeout").deps, 52.2965, -0.3134), null);
});

// ---- the forecast answer -------------------------------------------------------------------
Deno.test("forecast answer: days, credit, and a date past the last day carries no weather", () => {
  const raw = cases[0].raw;
  const today = cases[0].expected_days[0].date as string;
  const all = forecastAnswer(raw, today, null, false);
  assertEquals(all.credit, "Weather data from MET Norway");
  assertEquals(all.days, forecastDays(raw, today));
  assert(all.days.length >= 8);
  const last = all.days[all.days.length - 1].date;
  assert(all.beyond_from! > last);

  const day = forecastAnswer(raw, today, all.days[1].date, true);
  assertEquals(day.windSpeed, Math.round(all.days[1].wind_mean_ms! * 2.237));
  assertEquals(typeof day.temperature, "number");
  assertEquals(day.cached, true);

  const beyond = forecastAnswer(raw, today, "2027-01-15", false);
  assertEquals(beyond.available, false);
  assertEquals(beyond.reason, "beyond_forecast_range");
  for (const k of ["temperature", "windSpeed", "windDirection", "conditions", "precipitation", "humidity", "pressure"]) {
    assertEquals(k in beyond, false);
  }
});
Deno.test("a time step: nearest to the instant, none when too far, symbol in words", () => {
  const raw = cases[0].raw;
  const first = raw.properties.timeseries[0];
  const s = metStepAt(raw, Date.parse(first.time) + 10 * 60_000, 90 * 60_000)!;
  assertEquals(s.time, first.time);
  assertEquals(s.temp_c, first.data.instant.details.air_temperature);
  assertEquals(metStepAt(raw, Date.parse(first.time) - 5 * 3_600_000, 90 * 60_000), null);
  assertEquals(symbolWords("lightrainshowers_day"), "light rain showers");
  assertEquals(symbolWords("partlycloudy_night"), "partly cloudy");
  assertEquals(symbolWords("heavysleetandthunder"), "heavy sleet and thunder");
});
