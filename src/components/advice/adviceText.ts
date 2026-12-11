// 312: the words on the advice card (docs/ADVICE_SCREEN_SPEC.md). No React or network use.
import { prettyDate, type ParsedAdviceDate } from "@/lib/shared/advice_date";

/** The line under the card header saying which day is shown and why. */
export function dateNoteFor(parsed: Pick<ParsedAdviceDate, "iso" | "explicit">): string {
  return parsed.explicit
    ? `Showing ${prettyDate(parsed.iso)}.`
    : `No date in your question - showing today (${prettyDate(parsed.iso)}).`;
}

/** get-venue-advice's window: yesterday to 16 days ahead. */
export const inAdviceWindow = (daysAhead: number): boolean => daysAhead >= -1 && daysAhead <= 16;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function monthOf(iso?: string | null): string {
  const m = Number(String(iso ?? "").slice(5, 7));
  return MONTHS[m - 1] ?? "this month";
}

const KIND: Record<string, string> = {
  stillwater_small: "Small stillwater", stillwater_large: "Large reservoir", stillwater_wild: "Wild stillwater",
  stillwater_stocked_loch: "Stocked loch", stillwater_upland: "Upland stillwater",
  river_spate: "Spate river", river_small_stream: "Small stream", river_chalk: "Chalkstream",
};
export const planKindLabel = (kind?: string | null): string => (kind ? KIND[kind] ?? "" : "");

const TIER: Record<string, string> = {
  "venue-specific": "Venue-specific advice", "venue-blended": "Venue and water-type advice", generic: "Water-type advice",
};
export const tierLabel = (tier?: string | null): string => (tier ? TIER[tier] ?? "" : "");

/** "STRONG" -> "Strong"; codes with underscores read as words. */
export function ratingLabel(r?: string | null): string {
  if (!r) return "";
  const t = r.replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "2026-12-13T08:02" -> "08:02". */
export const clock = (v?: string | null): string => (v && /T\d{2}:\d{2}/.test(v) ? v.slice(11, 16) : "");

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export function compassPoint(deg?: number | null): string {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return "";
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

/** Temperatures to one decimal. */
export const oneDp = (n?: number | null): string => (typeof n === "number" && Number.isFinite(n) ? n.toFixed(1) : "");

export function shortDate(d?: string | null): string {
  if (!d) return "";
  const t = new Date(d.length === 10 ? d + "T00:00:00" : d);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
