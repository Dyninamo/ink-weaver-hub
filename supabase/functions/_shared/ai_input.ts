// 306 S8 — input checks for the paid AI functions, run before any quota is taken.
// No Deno or network use: the tests import this file.

export const VENUE_NAME_MAX = 120;
export const GHILLIE_PROMPT_MAX = 1500;
export const ANTHROPIC_MAX_CHARS = 60000;

/** YYYY-MM-DD and a real calendar date. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** A trimmed string cut to `max` characters; null when not a string or empty. */
export function capString(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length === 0 ? null : s.slice(0, max);
}

/** Only the listed keys, and only finite numbers (a numeric string is not a number). */
export function pickNumbers(obj: unknown, keys: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const k of keys) {
    const v = (obj as Record<string, unknown>)[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export type VenueDateCheck = { ok: true; venue: string; date: string } | { ok: false; error: string };

/** A venue name of 1–120 characters and a real YYYY-MM-DD date. */
export function checkVenueAndDate(venue: unknown, date: unknown, venueField: string, dateField: string): VenueDateCheck {
  if (typeof venue !== "string" || venue.trim().length === 0 || venue.length > VENUE_NAME_MAX) {
    return { ok: false, error: `${venueField} must be 1-${VENUE_NAME_MAX} characters` };
  }
  if (!isIsoDate(date)) return { ok: false, error: `${dateField} must be a real date, YYYY-MM-DD` };
  return { ok: true, venue, date };
}

/** The numeric weather keys the PWA sends to ask-ghillie, in both spellings. */
export const GHILLIE_WEATHER_KEYS = [
  "temp", "temp_c", "wind_speed", "wind_mph", "pressure", "pressure_mb",
  "cloud_pct", "humidity", "precip",
] as const;
export const GHILLIE_SURFACES = ["queries_tab", "pre_session", "mid_session", "venue_detail"] as const;

/** A weather snapshot rebuilt from known numeric keys, plus a compass wind direction; null when empty. */
export function cleanWeatherSnapshot(raw: unknown): Record<string, number | string> | null {
  const out: Record<string, number | string> = pickNumbers(raw, GHILLIE_WEATHER_KEYS);
  const dir = raw && typeof raw === "object" ? (raw as Record<string, unknown>).wind_dir : null;
  if (typeof dir === "string" && /^[NESW]{1,3}$/.test(dir)) out.wind_dir = dir;
  return Object.keys(out).length > 0 ? out : null;
}

/** Total characters of a system prompt plus its messages. */
export function promptChars(systemPrompt: string | undefined, messages: ReadonlyArray<{ content: string }>): number {
  let n = (systemPrompt ?? "").length;
  for (const m of messages) n += String(m?.content ?? "").length;
  return n;
}

/** A real YYYY-MM-DD date from `backDays` before today to `aheadDays` after it (UTC days). */
export function dateInWindow(date: unknown, now: Date, backDays: number, aheadDays: number): boolean {
  if (!isIsoDate(date)) return false;
  const DAY = 86400000;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const t = Date.parse(`${date}T00:00:00Z`);
  return t >= today - backDays * DAY && t <= today + aheadDays * DAY;
}
