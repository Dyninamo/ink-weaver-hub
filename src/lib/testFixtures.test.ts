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

  it("273: a fixture venue shows only to a fixture user of the same agent", () => {
    const CLAUDE = "04730c73-2460-49a0-bb02-81a15642ef73";
    const LOVABLE = "11111111-1111-4111-8111-111111111111";
    const client = {
      users: [CLAUDE, LOVABLE],
      venues: ["CLAUDE-TEST-SW", "CLAUDE-TEST-RV", "LOVABLE-TEST-SW", "LOVABLE-TEST-RV"],
      agents: {
        [CLAUDE]: "claude", [LOVABLE]: "lovable",
        "CLAUDE-TEST-SW": "claude", "CLAUDE-TEST-RV": "claude",
        "LOVABLE-TEST-SW": "lovable", "LOVABLE-TEST-RV": "lovable",
      } as const,
    };
    const venues = [{ venue_id: "AW-GRAFHAM" }, ...client.venues.map((venue_id) => ({ venue_id }))];
    const seen = (user: string | null) => withoutHidden(venues, hiddenVenueIds(client, user)).map((v) => v.venue_id);
    expect(seen(OWNER)).toEqual(["AW-GRAFHAM"]);
    expect(seen(null)).toEqual(["AW-GRAFHAM"]);
    expect(seen(CLAUDE)).toEqual(["AW-GRAFHAM", "CLAUDE-TEST-SW", "CLAUDE-TEST-RV"]);
    expect(seen(LOVABLE)).toEqual(["AW-GRAFHAM", "LOVABLE-TEST-SW", "LOVABLE-TEST-RV"]);
  });

  it("273: a fixture user with no agent recorded sees no fixture venue", () => {
    const client = { users: ["u1"], venues: ["LOVABLE-TEST-SW"], agents: { "LOVABLE-TEST-SW": "lovable" } as const };
    expect([...hiddenVenueIds(client, "u1")]).toEqual(["LOVABLE-TEST-SW"]);
  });
});
