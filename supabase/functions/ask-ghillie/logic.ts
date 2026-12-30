// 312: what ask-ghillie needs around its calls: the date rule and the prompt
// built from a get-venue-advice answer. No Deno or network use, so the tests import this file
// as deployed.
import { dateInWindow, isIsoDate } from "../_shared/ai_input.ts";

/** get-venue-advice's window: yesterday to 16 days ahead. */
export const ADVICE_BACK_DAYS = 1;
export const ADVICE_AHEAD_DAYS = 16;
export const DATE_ERROR = "date must be YYYY-MM-DD, from yesterday to 16 days ahead";

/** Today's date in Europe/London as YYYY-MM-DD. */
export function londonToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type DateCheck = { ok: true; date: string } | { ok: false; error: string };
/** The day the question is about: the body's `date`, else today in London. */
export function checkDate(raw: unknown, now: Date): DateCheck {
  if (raw == null || raw === "") return { ok: true, date: londonToday(now) };
  if (!isIsoDate(raw) || !dateInWindow(raw, now, ADVICE_BACK_DAYS, ADVICE_AHEAD_DAYS)) return { ok: false, error: DATE_ERROR };
  return { ok: true, date: raw };
}

export const normQuestion = (q: unknown): string => String(q ?? "").trim().toLowerCase();

/** 326: a question about opening hours or fishing times (boat and bank hours differ on waters with boats). */
const HOURS_RE = /\b(open|opens|opening|close|closes|closing|closed|hours?|what time|times?|until when|how late|how early|start|finish|first light|last light|dusk|dawn)\b/i;
export const isHoursQuestion = (q: string): boolean => HOURS_RE.test(q);

/** 326: what the Ghillie says when it must know boat or bank before giving hours. */
export const ACCESS_HOURS_QUESTION =
  "Will you be fishing from a boat or from the bank? Bank fishing follows the plan's hours, but boat times are set by the fishery for the day.";

/** 314: a date as an angler writes it: "Sunday 20 December 2026". Never the ISO form. */
export function longDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(d);
  return `${part({ weekday: "long" })} ${d.getUTCDate()} ${part({ month: "long" })} ${d.getUTCFullYear()}`;
}
/** 323: the day asked about, and how it stands to today (London), so "tomorrow" is read from today. */
export function dateLine(date: string, today?: string): string {
  if (!today) return `Date: ${longDate(date)}`;
  const days = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  const rel = days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday"
    : days > 1 ? `in ${days} days` : `${-days} days ago`;
  return `Date: ${longDate(date)} (${rel}; today is ${longDate(today)})`;
}

const PLAN_KIND_WORDS: Record<string, string> = {
  stillwater_small: "small stillwater", stillwater_large: "large reservoir", stillwater_wild: "wild stillwater",
  stillwater_stocked_loch: "stocked loch", stillwater_upland: "upland stillwater",
  river_spate: "spate river", river_small_stream: "small stream", river_chalk: "chalkstream",
};
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const MS_TO_MPH = 2.237;

const cut = (v: unknown, max = 300): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const hhmm = (v: unknown): string => (typeof v === "string" && /T\d{2}:\d{2}/.test(v) ? v.slice(11, 16) : cut(v, 5));
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** 327: minutes since midnight from 'HH:MM' or an ISO time; null when unreadable. */
const mins = (v: unknown): number | null => {
  const s = hhmm(v);
  return /^\d{2}:\d{2}$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null;
};
/** 327: "Fishing hours (from the plan): 07:30 to 16:38; fishing ends 42 minutes after sunset (15:56)." */
export function fishingHoursLine(plan: any[], sunset: unknown, boats = false): string {
  const rows = plan.filter((r) => mins(r?.from) != null && mins(r?.to) != null);
  if (!rows.length) return "";
  const start = hhmm(rows[0].from), end = hhmm(rows[rows.length - 1].to);
  let line = `Fishing hours (from the plan): ${start} to ${end}`;
  const set = mins(sunset), e = mins(end);
  if (set != null && e != null) {
    const d = e - set, n = Math.abs(d);
    const amount = n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} minutes`;
    line += d === 0 ? `; fishing ends at sunset (${hhmm(sunset)})`
      : `; fishing ends ${amount} ${d > 0 ? "after" : "before"} sunset (${hhmm(sunset)})`;
  }
  if (boats) line += "; boat times are set by the fishery for the day";
  return `${line}.`;
}

// deno-lint-ignore no-explicit-any
type Advice = Record<string, any>;

/** True when the answer says the water is closed on that date. */
export function isClosed(a: Advice | null | undefined): boolean {
  return !!a && (a.season_status?.open === false || a.season_status === 'closed' || a.season_status === 'migratory_only');
}

/** "Closed on DATE. Closed until 22 March." for a closed water, else "". */
export function closureLine(a: Advice | null | undefined, date: string): string {
  if (!isClosed(a)) return "";
  const name = cut(a!.venue?.name, 120) || "This water";
  const msg = cut(a!.plan_message, 200) || (a!.season_status?.reopens ? `Closed until ${cut(a!.season_status.reopens, 40)}.` : "Closed.");
  if (a!.season_status === 'migratory_only') return `TROUT PLAN UNAVAILABLE: ${msg}`;
  return `CLOSED: ${name} is closed to fishing on ${longDate(date)}. ${msg}`;
}

/** The advice the card shows, as compact prompt lines. */
export function adviceBlock(a: Advice, date: string, today?: string, access?: "boat" | "bank" | null): string {
  const out: string[] = [];
  for (const line of list(a.safety_lines)) out.push(`Safety — ${line.title}: ${line.text}`);
  if (a.species_note?.text) out.push(a.species_note.text);
  const closed = closureLine(a, date);
  if (closed) out.push(closed);
  const kind = PLAN_KIND_WORDS[a.plan_kind] ?? "";
  out.push(`Venue: ${cut(a.venue?.name, 120) || "unknown"}${kind ? ` (${kind})` : ""}`);
  out.push(dateLine(date, today));
  if (!closed && cut(a.plan_message)) out.push(`Plan note: ${cut(a.plan_message)}`);
  if (cut(a.rules_line)) out.push(`Fishery rules: ${cut(a.rules_line, 500)}`);

  if (a.boats === true) {
    out.push("Boats: available on this water.");
    out.push(`Fishing from: ${access === "boat" ? "a boat" : access === "bank" ? "the bank" : "not said"}`);
  } else if (a.boats === false) out.push("Boats: none (bank only).");

  const w = a.weather;
  if (w && a.forecast_available !== false) {
    const bits: string[] = [];
    const lo = num(w.temp_min_c), hi = num(w.temp_max_c), max = num(w.wind_max_ms), deg = num(w.wind_direction_deg);
    if (lo != null && hi != null) bits.push(`${lo} to ${hi} °C`);
    if (max != null) {
      const from = deg != null ? POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16] : cut(w.engine_bands?.wind_dir_sector, 3);
      bits.push(`wind up to ${Math.round(max * MS_TO_MPH)} mph${from ? ` from ${from}` : ""}`);
    }
    if (num(w.cloud_cover_pct) != null) bits.push(`cloud ${Math.round(w.cloud_cover_pct)}%`);
    if (num(w.precip_mm) != null) bits.push(`rain ${w.precip_mm} mm`);
    const rise = hhmm(w.sunrise ?? a.sunrise), set = hhmm(w.sunset ?? a.sunset);
    if (rise && set) bits.push(`sunrise ${rise}, sunset ${set}`);
    if (bits.length) out.push(`Weather: ${bits.join("; ")}`);
  } else if (cut(a.forecast_note)) {
    out.push(`Weather: ${cut(a.forecast_note)}`);
  }
  if (cut(a.read_text)) out.push(`Read of the day: ${cut(a.read_text, 600)}`);

  const plan = list(a.tactical_plan);
  if (plan.length) {
    const hours = !closed ? fishingHoursLine(plan, a.weather?.sunset ?? a.sunset, a.boats === true && access !== "bank") : "";
    if (hours) out.push(hours);
    out.push("Tactical plan:");
    for (const r of plan.slice(0, 8)) {
      const notes = list(r?.notes).map((n) => cut(n, 120)).filter(Boolean).join("; ");
      out.push(
        `- ${cut(r?.label, 80)} | Rig: ${cut(r?.rig)} | Flies: ${cut(r?.flies)} | Where: ${cut(r?.where)} | Why: ${cut(r?.why)}${notes ? ` | Note: ${notes}` : ""}`,
      );
    }
  }
  const names = (rows: unknown, key: string, n: number) =>
    list(rows).map((r) => cut(r?.[key], 60)).filter(Boolean).slice(0, n).join(", ");
  const venueFlies = names(a.venue_flies, "n", 12);
  if (venueFlies) out.push(`Top flies at this venue this month: ${venueFlies}`);
  const recFlies = names(a.fly_recommendations, "fly_name", 10);
  if (recFlies) out.push(`Recommended flies: ${recFlies}`);
  const hatches = names(a.monthly_hatches, "species", 8);
  if (hatches) out.push(`Hatches this month: ${hatches}`);
  const spots = names(a.top_spots, "name", 6);
  if (spots) out.push(`Named spots: ${spots}`);
  return out.join("\n");
}

export interface RankedFly { pattern_name: string; rank: number | null; suitability?: string | null }
/** 312: the no-venue fly list, from fly_month_rank. */
export function flyBlock(flies: RankedFly[], waterLabel: string | null, month: string): string {
  if (!flies.length) return "";
  return `Top patterns for ${waterLabel ?? "this water type"} in ${month}, in order:\n${
    flies.map((f) => `${f.rank ?? "?"}. ${cut(f.pattern_name, 60)}${f.suitability ? ` (${cut(f.suitability, 40)})` : ""}`).join("\n")
  }`;
}

const SHAPE = `Reply with two parts only:

1) NARRATIVE: 2-5 short sentences of practical advice that answer the question. No fluff, no greetings.
2) CHIPS: 2-5 actionable chips as a JSON array. Each chip:
   { "category": "swap_in" | "change_line" | "retrieve" | "spot" | "method",
     "label": "<short imperative, max 5 words>",
     "detail": "<optional one-line reason, <80 chars>" }

For category "swap_in", you MUST also include a "fly_name" field with the fly's name exactly as written in the advice. Skip the swap_in chip if it does not map to one named fly.

Wind in mph, temperatures in °C. Write dates as an angler would ('Sunday 20 December'), never as 2026-12-20. The date line says which day the angler is asking about and how it stands to today. When the angler says "today", "tomorrow" or a weekday, it means the day on that line: never count from it.

Output ONLY this exact JSON shape (no markdown):
{"narrative": "...", "chips": [...], "confidence": "high"|"medium"|"low"}`;

const PERSONA = `You are "the Ghillie", a calm, plain-spoken UK fly-fishing guide.`;

export type Grounding =
  | { kind: "advice"; advice: Advice; date: string; today?: string; access?: "boat" | "bank" | null }
  | { kind: "flies"; text: string }
  | { kind: "none" };

/** The system prompt. For a closed water it starts with the closure. */
export function buildSystemPrompt(g: Grounding): string {
  if (g.kind === "advice") {
    const closed = closureLine(g.advice, g.date);
    const head = closed ? `${closed}\n\n${PERSONA}` : PERSONA;
    const closedRule = closed
      ? `\n- The water is closed on that date: say so first and say when it reopens, and suggest nothing to fish there.`
      : "";
    return `${head}

ADVICE (the angler sees this on the card beside your answer):
${adviceBlock(g.advice, g.date, g.today, g.access)}

RULES
- Answer the question from the advice above.
- When fishing begins and ends comes from the "Fishing hours" line only. If you mention sunset, use that line's words about it exactly ("42 minutes after sunset"); never work out yourself whether a time is before or after sunset, and never give sunset as the end of fishing.${g.access === "boat" ? `
- The angler is fishing from a boat. Use the plan's depths, lines and flies, and turn its bank places into drifts over the same water. Boat times are set by the fishery: if asked, say to check the boat times for the day, and never invent them.` : g.access === "bank" ? `
- The angler is fishing from the bank: answer for the bank only.` : g.advice.boats === true ? `
- Boats are available here and the angler has not said whether they will fish from a boat or the bank. When the answer depends on it (when to fish, where to fish, or how: line, depth, retrieve, drift or method), give both in the narrative, the bank first: "From the bank: ..." then "From a boat: ...". For the boat, use the plan's depths, lines and flies and turn its bank places into drifts over the same water; boat times are set by the fishery for the day, so for hours say to check the boat times and never invent them. Up to 6 sentences when giving both. Questions only about flies, knots, rules, the season or the weather are answered once, as usual.` : ""}
- Never contradict the plan, the fishery rules or the season.
- Never invent boat details: skippers or boatmen, boat times, numbers of boats, engines or prices, unless the advice gives them. If the angler asks when to fish or about opening hours on a water with boats, give the bank hours from the "Fishing hours" line and say that boat times are set by the fishery for the day.
- Do not state depths, lines, times or flies that are not in the advice; say "the plan says ..." where it helps.
- Chips must also come from the advice.${closedRule}
- If the question is not about this water or day (knots, casting), answer it plainly without adding tactics.

${SHAPE}`;
  }
  if (g.kind === "flies") {
    return `${PERSONA}

${g.text}

RULES
- When recommending flies, draw from the list above, leaning on the first unless the question steers elsewhere.
- There is no plan, weather or venue advice for this question: do not state depths, times or local hatches as fact.
- If the question is off-topic (presentation, knots), answer normally without citing flies.

${SHAPE}`;
  }
  return `${PERSONA}

There is no advice data for this question. Be honest about that: prefer presentation and method advice over fly names, recommend only conservative general patterns, and do not invent local hatches, depths or times.

${SHAPE}`;
}
