// Prompt 292 — the database hides test venues (venues_new filters itself), so no screen hides anything.
// The client only asks "am I a test login, and which test venues may I see?" through my_test_status(),
// which returns the caller's own answer and never another user's id. `test_fixtures` is not readable here.
// A test session (271) triggers none of the shared side-effects; if the question cannot be answered the
// session is treated as a test session, so a failed read never adds a test session to shared figures.
import { supabase } from "@/integrations/supabase/client";

export type FixtureAgent = "claude" | "lovable" | "sindri";
export interface TestStatus {
  is_test_login: boolean;
  agent: FixtureAgent | null;
  /** Only the test venues this caller may see: their agent's, all of them for an admin, none for a real user. */
  test_venue_ids: string[];
}

const cache = new Map<string, Promise<TestStatus>>();

/** Asked once per signed-in user per page load; a failed call is not cached. */
export function loadTestStatus(userId: string): Promise<TestStatus> {
  let p = cache.get(userId);
  if (!p) {
    p = (async () => {
      const { data, error } = await (supabase as any).rpc("my_test_status");
      if (error || !data) { cache.delete(userId); throw error ?? new Error("my_test_status returned nothing"); }
      return {
        is_test_login: data.is_test_login === true,
        agent: (data.agent ?? null) as FixtureAgent | null,
        test_venue_ids: Array.isArray(data.test_venue_ids) ? data.test_venue_ids : [],
      };
    })();
    cache.set(userId, p);
  }
  return p;
}

/** The caller is a test login, or the venue is one of the test venues they may see. */
export function isTestSession(s: TestStatus, venueId: string | null | undefined): boolean {
  return s.is_test_login || (!!venueId && s.test_venue_ids.includes(venueId));
}

/** Fails closed: when the status cannot be read, the session counts as a test session. */
export async function isTestSessionFor(userId: string, venueId: string | null | undefined): Promise<boolean> {
  try { return isTestSession(await loadTestStatus(userId), venueId); }
  catch (e) { console.warn("[testFixtures] my_test_status failed; treating the session as a test session", e); return true; }
}
