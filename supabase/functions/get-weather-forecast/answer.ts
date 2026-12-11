// Prompt 310 — the forecast answer from one MET Norway body. No Deno or network use: tests import it.
import { forecastDays, METNO_CREDIT, type MetDay } from "../_shared/metno.ts";
import { compass16, londonNoonMs, metStepAt, MS_TO_MPH } from "../_shared/metno_fetch.ts";

const DAY_MS = 86_400_000;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export interface ForecastAnswer {
  credit: string;
  days: MetDay[];
  beyond_from: string | null;       // the first date MET has no day for
  [k: string]: unknown;
}

/** `today` is the London date. With `date`, the pre-310 top-level fields for that day are added;
 *  a date MET has no day for gets the 306 body (available: false), never invented numbers. */
// deno-lint-ignore no-explicit-any
export function forecastAnswer(raw: any, today: string, date: string | null, cached: boolean): ForecastAnswer {
  const days = forecastDays(raw, today);
  const last = days.length ? days[days.length - 1].date : null;
  const base: ForecastAnswer = { credit: METNO_CREDIT, days, beyond_from: last ? addDays(last, 1) : null };
  if (!date) return base;
  const day = days.find((d) => d.date === date);
  if (!day) {
    return {
      ...base, available: false, reason: "beyond_forecast_range",
      // the first day on which MET's range will reach the date
      available_from: days.length ? addDays(date, -(days.length - 1)) : null,
    };
  }
  const noon = metStepAt(raw, londonNoonMs(date), 6 * 3_600_000);
  const round = (x: number | null | undefined) => (x == null ? null : Math.round(x));
  return {
    ...base,
    temperature: round(noon?.temp_c ?? day.temp_avg_c),
    windSpeed: day.wind_mean_ms == null ? null : Math.round(day.wind_mean_ms * MS_TO_MPH), // m/s to mph
    windDirection: compass16(day.wind_direction_deg),
    conditions: noon?.conditions ?? "",
    precipitation: day.precip_mm,
    precipitationProbability: round(noon?.precip_prob_pct),
    humidity: round(noon?.humidity_pct),
    pressure: round(day.pressure_msl_hpa),
    cached,
  };
}
