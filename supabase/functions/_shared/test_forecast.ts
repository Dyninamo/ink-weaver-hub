// 331: forecasts built from a test login's chosen weather. Nothing here runs for a real caller.
// No Deno or network use: the tests import this file.
import { METNO_CREDIT, type MetDay } from "./metno.ts";
import { compass16, MS_TO_MPH } from "./metno_fetch.ts";
import type { TestInputs, TestWeather } from "./test_inputs.ts";

const round1 = (x: number) => Math.round(x * 10) / 10;
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Neither forecast reader uses the river state, so `river` is always false; `weather` says whether test weather was used. */
export function testInputsMarker(t: Pick<TestInputs, "source" | "label">, date: string, weather: boolean) {
  return { source: t.source, label: t.label, date, weather, river: false as const };
}

export function testConditions(w: TestWeather): string {
  if (w.precip_mm >= 1) return "rain";
  if (w.cloud_cover_pct != null && w.cloud_cover_pct >= 70) return "cloudy";
  if (w.cloud_cover_pct != null && w.cloud_cover_pct <= 20) return "clear";
  return "partly cloudy";
}

export type TestMetDay = Omit<MetDay, "hours_covered"> & { hours_covered: null };

/** get-weather-forecast's answer for one test day. With `date`, the top-level day fields are added;
 *  figures the test weather does not hold (rain chance, humidity) are null, never invented. */
export function testForecastAnswer(w: TestWeather, date: string | null, today: string, inputs: Pick<TestInputs, "source" | "label">) {
  const on = date ?? today;
  const day: TestMetDay = {
    date: on,
    temp_max_c: w.temp_max_c, temp_min_c: w.temp_min_c, temp_avg_c: round1((w.temp_max_c + w.temp_min_c) / 2),
    precip_mm: w.precip_mm,
    wind_max_ms: w.wind_max_ms, wind_mean_ms: w.wind_mean_ms, gust_max_ms: null,
    wind_direction_deg: w.wind_direction_deg ?? null,
    cloud_pct: w.cloud_cover_pct ?? null,
    pressure_msl_hpa: w.pressure_hpa, pressure_surface_hpa: null,
    hours_covered: null,
  };
  const base = {
    credit: METNO_CREDIT, days: [day], beyond_from: nextDay(on),
    test_inputs: testInputsMarker(inputs, on, true),
  };
  if (!date) return base;
  return {
    ...base,
    temperature: Math.round(day.temp_avg_c!),
    windSpeed: Math.round(w.wind_mean_ms * MS_TO_MPH), // m/s to mph
    windDirection: compass16(day.wind_direction_deg),
    conditions: testConditions(w),
    precipitation: w.precip_mm,
    precipitationProbability: null,
    humidity: null,
    pressure: Math.round(w.pressure_hpa),
    cached: false,
  };
}

/** get-ai-advice-v2's forecast from test weather. */
export function testAdviceForecast(w: TestWeather) {
  return {
    temp: round1((w.temp_max_c + w.temp_min_c) / 2),
    wind_speed_ms: w.wind_mean_ms,
    wind_speed_mph: round1(w.wind_mean_ms * MS_TO_MPH),
    wind_dir: w.wind_direction_deg == null ? "W" : compass16(w.wind_direction_deg),
    precip_mm_hr: w.precip_mm / 24,
    pressure: w.pressure_hpa,
    humidity: 75,
    conditions: testConditions(w),
    is_historical: false,
    source: "test" as const,
  };
}
