import { describe, expect, it, vi } from "vitest";
import { fixturesFromRows, isTestSession } from "../../supabase/functions/_shared/test_fixtures";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { hiddenVenueIds, withoutHidden } from "./testFixtures";

// 271: a session is a test session when its user is a fixture user OR its venue is a fixture venue.
const rows = [
  { kind: "user", id: "04730c73-2460-49a0-bb02-81a15642ef73" },
  { kind: "user", id: "1ada04f4-c2d6-46b6-8e3b-5c6ca01c04e5" },
  { kind: "venue", id: "TEST-TOUR" },
];
const OWNER = "43928498-a5f6-486c-a6ad-3e0b958d505d";

describe("271: test fixtures", () => {
  const f = fixturesFromRows(rows);

  it("a fixture user's session is a test session at any venue", () => {
    expect(isTestSession(f, "04730c73-2460-49a0-bb02-81a15642ef73", "AW-GRAFHAM")).toBe(true);
  });

  it("anyone's session at a fixture venue is a test session", () => {
    expect(isTestSession(f, OWNER, "TEST-TOUR")).toBe(true);
  });

  it("a real user's session at a real venue is not a test session", () => {
    expect(isTestSession(f, OWNER, "AW-GRAFHAM")).toBe(false);
    expect(isTestSession(f, OWNER, null)).toBe(false);
  });

  it("the venue search hides the fixture venue from everyone but a fixture user", () => {
    const client = { users: rows.filter((r) => r.kind === "user").map((r) => r.id), venues: ["TEST-TOUR"] };
    const venues = [{ venue_id: "AW-GRAFHAM" }, { venue_id: "TEST-TOUR" }];
    expect(withoutHidden(venues, hiddenVenueIds(client, OWNER))).toEqual([{ venue_id: "AW-GRAFHAM" }]);
    expect(withoutHidden(venues, hiddenVenueIds(client, null))).toEqual([{ venue_id: "AW-GRAFHAM" }]);
    expect(withoutHidden(venues, hiddenVenueIds(client, "04730c73-2460-49a0-bb02-81a15642ef73"))).toHaveLength(2);
  });
});
