// Prompt 296 — service-role readers bypass the venues_new read policy, so they apply its rule
// for the caller here: a listed venue (active, dormant) is for everyone; a provisional venue only
// for an angler who asked for it; rejected and merged venues for nobody.
export const LISTED_LIFECYCLES = ["active", "dormant"];

export function isListed(lifecycle: string | null | undefined): boolean {
  return lifecycle == null || LISTED_LIFECYCLES.includes(lifecycle);
}

/** True when this user has a request for that provisional venue. A failed read counts as no. */
// deno-lint-ignore no-explicit-any
export async function isRequester(supabase: any, venueId: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const { data, error } = await supabase
    .from("venue_requests").select("request_id")
    .eq("provisional_venue_id", venueId).eq("user_id", userId).limit(1);
  if (error) { console.error("venue_requests read failed:", error.message); return false; }
  return (data ?? []).length > 0;
}

/** The first row this user may use: a listed venue, else a provisional one they asked for. */
// deno-lint-ignore no-explicit-any
export async function pickUsableVenue<T extends { venue_id: string; lifecycle?: string | null }>(supabase: any, rows: T[] | null | undefined, userId: string | null | undefined): Promise<T | null> {
  const list = rows ?? [];
  const listed = list.find((r) => isListed(r.lifecycle));
  if (listed) return listed;
  for (const r of list) {
    if (r.lifecycle === "provisional" && await isRequester(supabase, r.venue_id, userId)) return r;
  }
  return null;
}
