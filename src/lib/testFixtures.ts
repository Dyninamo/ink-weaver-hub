// Prompts 271/273 — a test venue is invisible to everyone but its own agent's test accounts, and a test session
// (fixture user OR fixture venue) triggers none of the shared side-effects.
import { supabase } from "@/integrations/supabase/client";

export type FixtureAgent = "claude" | "lovable" | "sindri";
export interface TestFixtures {
  users: string[];
  venues: string[];
  /** 273: which agent each fixture belongs to, by fixture id. */
  agents?: Record<string, FixtureAgent | null | undefined>;
}

let cached: Promise<TestFixtures> | null = null;

/** Read once per page load; a failed read is not cached. */
export function loadTestFixtures(): Promise<TestFixtures> {
  if (!cached) {
    cached = (async () => {
      const { data, error } = await (supabase as any).from("test_fixtures").select("kind, id, agent");
      if (error) { cached = null; throw error; }
      const rows = (data ?? []) as Array<{ kind: string; id: string; agent: FixtureAgent | null }>;
      return {
        users: rows.filter((r) => r.kind === "user").map((r) => r.id),
        venues: rows.filter((r) => r.kind === "venue").map((r) => r.id),
        agents: Object.fromEntries(rows.map((r) => [r.id, r.agent])),
      };
    })();
  }
  return cached;
}

/**
 * Venue ids this user must not see (273): a fixture venue shows only to a fixture user of the
 * same agent. The owner, every real user and a signed-out visitor see none of them.
 */
export function hiddenVenueIds(f: TestFixtures, userId: string | null | undefined): Set<string> {
  const agent = userId && f.users.includes(userId) ? f.agents?.[userId] : null;
  if (!agent) return new Set(f.venues);
  return new Set(f.venues.filter((v) => f.agents?.[v] !== agent));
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
