// Prompt 271 — the test venue is invisible to everyone but the test accounts, and a test session
// (fixture user OR fixture venue) triggers none of the shared side-effects.
import { supabase } from "@/integrations/supabase/client";

export interface TestFixtures { users: string[]; venues: string[] }

let cached: Promise<TestFixtures> | null = null;

/** Read once per page load; a failed read is not cached. */
export function loadTestFixtures(): Promise<TestFixtures> {
  if (!cached) {
    cached = (async () => {
      const { data, error } = await (supabase as any).from("test_fixtures").select("kind, id");
      if (error) { cached = null; throw error; }
      const rows = (data ?? []) as Array<{ kind: string; id: string }>;
      return {
        users: rows.filter((r) => r.kind === "user").map((r) => r.id),
        venues: rows.filter((r) => r.kind === "venue").map((r) => r.id),
      };
    })();
  }
  return cached;
}

/** Venue ids this user must not see: every fixture venue, unless the user is a fixture user. */
export function hiddenVenueIds(f: TestFixtures, userId: string | null | undefined): Set<string> {
  if (userId && f.users.includes(userId)) return new Set();
  return new Set(f.venues);
}

export function isTestSession(f: TestFixtures, userId: string | null | undefined, venueId: string | null | undefined): boolean {
  return (!!userId && f.users.includes(userId)) || (!!venueId && f.venues.includes(venueId));
}

export function withoutHidden<T extends { venue_id?: string | null }>(rows: T[], hidden: Set<string>): T[] {
  return hidden.size === 0 ? rows : rows.filter((r) => !r.venue_id || !hidden.has(r.venue_id));
}

/** Hidden venue ids for this user. If the list cannot be read, nothing is hidden (search keeps working). */
export async function hiddenTestVenueIds(userId: string | null | undefined): Promise<Set<string>> {
  try { return hiddenVenueIds(await loadTestFixtures(), userId); }
  catch (e) { console.warn("[testFixtures] could not read test_fixtures", e); return new Set(); }
}
