// 309: what get-venue-advice needs around the plan engine (`plan_engine.ts`, master's, unchanged):
// the venue's facts from a `venue_plan_facts` row, the plan document from `advice_tactical_plans`
// rows, and the season gate. No Deno or network use, so the tests import this file as deployed.
import { inSeason, type PlanDoc, type PlanFacts, type PlanMeta, type PlanRowTemplate } from "./plan_engine.ts";

/** The plan file's `season_buckets` (plan_engine.test.ts checks they still match the file). */
export const SEASON_BUCKETS: Record<string, number[]> = {
  winter: [11, 12, 1, 2], early_spring: [3], spring: [4], late_spring: [5],
  early_summer: [6], summer: [7, 8], early_autumn: [9], autumn: [10],
};
/** The plan file's `kind_defaults` hours (also checked against the file). */
export const KIND_DEFAULTS: Record<string, { assume_open: string | null; assume_close: string | null }> = {
  stillwater_small: { assume_open: "08:00", assume_close: null },
  stillwater_large: { assume_open: null, assume_close: null },
  stillwater_wild: { assume_open: null, assume_close: null },
  stillwater_stocked_loch: { assume_open: "08:00", assume_close: null },
  stillwater_upland: { assume_open: "08:00", assume_close: null },
  river_spate: { assume_open: null, assume_close: null },
  river_small_stream: { assume_open: null, assume_close: null },
  river_chalk: { assume_open: "09:30", assume_close: null },
};

export interface FactsRow {
  closed_days?: unknown;
  kind?: string | null; latitude?: number | null; longitude?: number | null; altitude_ft?: number | null;
  opens?: string | null; closes?: string | null; species?: string | null; seasons?: string | null;
  method_bans?: string | null; single_fly?: number | null; boats?: number | null; rules_line?: string | null;
}
/** JSON held as text; null, empty or unreadable text is null (= unknown). */
export function jsonText<T>(text: string | null | undefined): T | null {
  if (text == null || text.trim() === "") return null;
  try { return (JSON.parse(text) as T) ?? null; } catch { return null; }
}
export type VenueFacts = Omit<PlanFacts, "lat" | "lon" | "kind"> & { lat: number | null; lon: number | null; kind: string | null };
/** The engine's facts from the row; the venue's own position fills a missing one. */
export function parseFacts(row: FactsRow | null | undefined, venue: { latitude?: number | null; longitude?: number | null }): VenueFacts {
  return {
    kind: row?.kind || null,
    lat: row?.latitude ?? venue.latitude ?? null,
    lon: row?.longitude ?? venue.longitude ?? null,
    altitude_ft: row?.altitude_ft ?? null,
    opens: jsonText<string[] | string>(row?.opens),
    closes: jsonText<string[]>(row?.closes),
    species: jsonText<string[]>(row?.species),
    seasons: jsonText<Record<string, [string, string]>>(row?.seasons),
    method_bans: jsonText<string[]>(row?.method_bans),
    single_fly: row?.single_fly ?? null,
    boats: row?.boats ?? null,
  };
}

export interface PlanDbRow {
  water_kind: string; season: string; slot: number; label: string; rig: string; flies: string;
  where_text: string; why: string; meta?: string | null;
}
/** True when the rows are in the new format (they carry `meta`). */
export const hasMeta = (rows: PlanDbRow[]): boolean => rows.some((r) => jsonText<PlanMeta>(r.meta)?.window != null);
/** The engine's plan document from table rows, in slot order. A row without a window is left out. */
export function buildPlanDoc(rows: PlanDbRow[]): PlanDoc {
  const plans: Record<string, PlanRowTemplate[]> = {};
  for (const r of [...rows].sort((a, b) => a.slot - b.slot)) {
    const meta = jsonText<PlanMeta>(r.meta);
    if (!meta?.window) continue;
    (plans[`${r.water_kind}__${r.season}`] ??= []).push([r.label, r.rig, r.flies, r.where_text, r.why, meta]);
  }
  return { season_buckets: SEASON_BUCKETS, plans, kind_defaults: KIND_DEFAULTS };
}

const GATE_QUARRY = ["brown_trout", "rainbow_trout", "grayling"];
export interface SeasonStatus { open: boolean; reopens: string | null; migratory: string[]; migratory_open: string[] }
/**
 * The season gate, on the calendar date. Closed when the facts give at least one season for
 * brown trout, rainbow trout or grayling and the date is inside none; `reopens` is the earliest
 * season start after the date (MM-DD). No known season = open.
 */
export function seasonStatus(seasons: Record<string, [string, string]> | null | undefined, date: string): SeasonStatus {
  const migratory = ['salmon', 'sea_trout'].filter(s => {
    const oc = seasons?.[s];
    return Array.isArray(oc) && oc.length === 2 && !!oc[0] && !!oc[1];
  });
  const extra = { migratory, migratory_open: migratory.filter(s => inSeason(date, seasons![s])) };
  const known = GATE_QUARRY.map((s) => seasons?.[s])
    .filter((oc): oc is [string, string] => Array.isArray(oc) && oc.length === 2 && !!oc[0] && !!oc[1]);
  if (!known.length || known.some((oc) => inSeason(date, oc))) return { open: true, reopens: null, ...extra };
  const md = date.slice(5);
  const starts = known.map((oc) => oc[0]).sort();
  return { open: false, reopens: starts.find((s) => s > md) ?? starts[0], ...extra };
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Closed until 15 March" from an MM-DD. */
export function closedUntilText(reopens: string | null): string {
  if (!reopens) return "Closed";
  const [m, d] = reopens.split("-").map(Number);
  return MONTHS[m - 1] ? `Closed until ${d} ${MONTHS[m - 1]}` : "Closed";
}

export interface ClosedDayRule { days?: number[]; months?: number[]; dates?: string[] }
export function parseClosedDays(v: unknown): ClosedDayRule[] {
  const a = typeof v === "string" ? jsonText<ClosedDayRule[]>(v) : v;
  return Array.isArray(a) ? a as ClosedDayRule[] : [];
}
const DAY_PLURAL = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
function monthsText(months: number[]): string {
  const run = months.every((m, i) => i === 0 || m === (months[i - 1] % 12) + 1);
  if (run && months.length > 1) return `from ${MONTHS[months[0] - 1]} to ${MONTHS[months[months.length - 1] - 1]}`;
  const names = months.map((m) => MONTHS[m - 1]);
  return "in " + (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
}
/** The day gate, after the season gate. */
export function dayStatus(closedDays: ClosedDayRule[] | null | undefined, date: string): { open: boolean; text: string | null } {
  const [y, m, d] = date.split("-").map(Number);
  const iso = ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1;
  for (const rule of closedDays ?? []) {
    if ((rule.dates ?? []).includes(date.slice(5))) return { open: false, text: `Closed on ${d} ${MONTHS[m - 1]}` };
    const months = rule.months;
    if ((rule.days ?? []).includes(iso) && (!months || !months.length || months.includes(m))) {
      const tail = months && months.length && months.length < 12 ? " " + monthsText(months) : "";
      return { open: false, text: `Closed on ${DAY_PLURAL[iso - 1]}${tail}` };
    }
  }
  return { open: true, text: null };
}
