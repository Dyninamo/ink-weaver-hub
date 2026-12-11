// 312/313: which venue an advice question is about. Order: a listed venue named in the question
// (found by the phone's matcher, src/lib/shared/venueQueryCore.ts), else the venue picked above
// the box, else the angler's home venue. No React or network use.
import { extractVenueName, setVenueList } from "./shared/venueQueryCore";

export interface AdviceVenue {
  venue_id: string;
  name: string;
  county?: string | null;
  aliases?: unknown;
}
export type VenueSource = "question" | "picker" | "home";
export interface ResolvedVenue { venue: AdviceVenue; source: VenueSource }

// The matcher keeps one venue list; hand it over again only when the caller's list changes.
let given: AdviceVenue[] | null = null;

/** The listed venue named in the question, or null. */
export function venueInQuestion(question: string, venues: AdviceVenue[]): AdviceVenue | null {
  if (!question.trim() || venues.length === 0) return null;
  if (given !== venues) {
    setVenueList(venues);
    given = venues;
  }
  const name = extractVenueName(question)?.toLowerCase();
  if (!name) return null;
  return venues.find((v) => v.name.toLowerCase() === name) ?? null;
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
