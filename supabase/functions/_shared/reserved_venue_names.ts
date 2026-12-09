// Prompt 296 — names that are never a venue. One list for the PWA form and request-venue.
export const RESERVED_VENUE_NAMES = new Set([
  "home", "practice", "office", "garden", "test", "tbc", "n/a", "none",
  "private", "unknown", "anywhere", "everywhere",
]);

export function isReservedName(name: string): boolean {
  const normalised = name.trim().toLowerCase();
  if (RESERVED_VENUE_NAMES.has(normalised)) return true;
  if (normalised.length < 3) return true;
  return false;
}
