/**
 * Prompt 271 — test runs leave nothing in real figures.
 * A session is a test session when its user is a fixture user OR its venue is a fixture venue
 * (rows of public.test_fixtures). Every writer of shared figures reads the fixtures once per call
 * and leaves test sessions out. The two rule functions use no Deno or network, so the project's
 * tests import them directly.
 */
export interface TestFixtures { users: Set<string>; venues: Set<string> }

export function fixturesFromRows(rows: Array<{ kind: string; id: string }> | null | undefined): TestFixtures {
  const f: TestFixtures = { users: new Set(), venues: new Set() };
  for (const r of rows ?? []) {
    if (r.kind === "user") f.users.add(r.id);
    else if (r.kind === "venue") f.venues.add(r.id);
  }
  return f;
}

export function isTestSession(
  f: TestFixtures,
  userId: string | null | undefined,
  venueId: string | null | undefined,
): boolean {
  return (!!userId && f.users.has(userId)) || (!!venueId && f.venues.has(venueId));
}

/** One small read. Throws when the list cannot be read, so a test run never slips into real figures. */
// deno-lint-ignore no-explicit-any
export async function loadTestFixtures(supabase: any): Promise<TestFixtures> {
  const { data, error } = await supabase.from("test_fixtures").select("kind, id");
  if (error) throw new Error(`test_fixtures read failed: ${error.message}`);
  return fixturesFromRows(data);
}
