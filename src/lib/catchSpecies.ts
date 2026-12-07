// 267 Task 4 — the species a catch can be saved as, in the canonical spelling the phone app
// and the vocabulary use ("Rainbow Trout", never "Rainbow"). One list for the live catch form
// and the catch editor, so an edit never rewrites a species into a short form.
export const SPECIES_BY_VENUE: Record<"stillwater" | "river", string[]> = {
  stillwater: ["Rainbow Trout", "Brown Trout", "Brook Trout", "Tiger Trout", "Blue Trout"],
  river: ["Brown Trout", "Grayling", "Sea Trout", "Salmon", "Rainbow Trout"],
};

export const DEFAULT_CATCH_SPECIES = "Rainbow Trout";

/** Every species either live list offers, stillwater order first, then "Other". */
export const CATCH_SPECIES: string[] = [
  ...new Set([...SPECIES_BY_VENUE.stillwater, ...SPECIES_BY_VENUE.river]),
  "Other",
];
