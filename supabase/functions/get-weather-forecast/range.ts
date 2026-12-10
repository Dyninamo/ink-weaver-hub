// 306 Task 2 — is a date inside the 5-day forecast? No Deno or network use: the tests import this file.
export const FORECAST_DAYS = 5;

export type ForecastRange =
  | { kind: "invalid" }
  | { kind: "past" }
  | { kind: "ok" }
  | { kind: "beyond"; body: { available: false; reason: "beyond_forecast_range"; available_from: string } };

const DAY_MS = 86400000;

/** `date` is YYYY-MM-DD; `now` is the current instant (days are counted in UTC). */
export function forecastRange(date: unknown, now: Date): ForecastRange {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { kind: "invalid" };
  const requested = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(requested) || new Date(requested).toISOString().slice(0, 10) !== date) return { kind: "invalid" };
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (requested < today) return { kind: "past" };
  if (requested > today + FORECAST_DAYS * DAY_MS) {
    return {
      kind: "beyond",
      body: {
        available: false,
        reason: "beyond_forecast_range",
        available_from: new Date(requested - FORECAST_DAYS * DAY_MS).toISOString().slice(0, 10),
      },
    };
  }
  return { kind: "ok" };
}
