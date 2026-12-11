// 312: which venue an advice question is about. Order: a listed venue named in the question
// (exact, else the longest name contained in it), else the venue picked above the box, else
// the angler's home venue. No React or network use.

export interface AdviceVenue {
  venue_id: string;
  name: string;
  county?: string | null;
  aliases?: unknown;
}
export type VenueSource = "question" | "picker" | "home";
export interface ResolvedVenue { venue: AdviceVenue; source: VenueSource }

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A venue is often asked for by the distinctive part of its name ("grafham" for Grafham Water).
const TRAILING = /\s+(water|waters|reservoir|reservoirs|lake|lakes|loch|fishery|fisheries|trout fishery|fly fishery|stillwater)$/;
const LEADING = /^(river|loch|llyn|lough|lake)\s+/;
const TOO_COMMON = new Set([
  "home", "trout", "river", "water", "upper", "lower", "north", "south", "middle", "small", "large",
  "church", "bridge", "manor", "valley", "castle", "white", "black", "green", "spring", "summer", "autumn", "winter",
]);

function aliasList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((a): a is string => typeof a === "string") : [];
}
/** The short form of a name, or null when it is too short or too common to stand alone. */
export function coreName(name: string): string | null {
  const full = norm(name);
  const core = full.replace(TRAILING, "").replace(LEADING, "").trim();
  if (!core || core === full || core.length < 5 || TOO_COMMON.has(core)) return null;
  return core;
}

/** The listed venue named in the question, or null. */
export function venueInQuestion(question: string, venues: AdviceVenue[]): AdviceVenue | null {
  const q = norm(question);
  if (!q) return null;
  const padded = ` ${q} `;
  let best: { venue: AdviceVenue; len: number } | null = null;
  let bestCore: { venue: AdviceVenue; len: number } | null = null;
  for (const v of venues) {
    const keys = [v.name, ...aliasList(v.aliases)].map(norm).filter((k) => k.length >= 4);
    for (const k of keys) {
      if (k === q) return v; // exact
      if (padded.includes(` ${k} `) && (!best || k.length > best.len)) best = { venue: v, len: k.length };
    }
    const core = coreName(v.name);
    if (core && padded.includes(` ${core} `) && (!bestCore || core.length > bestCore.len)) bestCore = { venue: v, len: core.length };
  }
  return (best ?? bestCore)?.venue ?? null;
}

export function resolveAdviceVenue(
  question: string,
  venues: AdviceVenue[],
  opts: { picked?: AdviceVenue | null; home?: AdviceVenue | null },
): ResolvedVenue | null {
  const named = venueInQuestion(question, venues);
  if (named) return { venue: named, source: "question" };
  if (opts.picked) return { venue: opts.picked, source: "picker" };
  if (opts.home) return { venue: opts.home, source: "home" };
  return null;
}
