import { describe, expect, it, vi } from "vitest";
import { fixturesFromRows, isTestSession } from "../../supabase/functions/_shared/test_fixtures";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { isTestSession as clientIsTestSession, isTestSessionFor, loadTestStatus } from "./testFixtures";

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
});

// 292: the client no longer reads test_fixtures or hides venues; it asks my_test_status() about the caller only.
describe("292: client test status", () => {
  it("a test login's session is a test session at any venue", () => {
    const s = { is_test_login: true, agent: "claude" as const, test_venue_ids: ["CLAUDE-TEST-SW"] };
    expect(clientIsTestSession(s, "AW-GRAFHAM")).toBe(true);
    expect(clientIsTestSession(s, null)).toBe(true);
  });

  it("an admin at a test venue is a test session; at a real venue it is not", () => {
    const s = { is_test_login: false, agent: null, test_venue_ids: ["CLAUDE-TEST-SW", "LOVABLE-TEST-RV"] };
    expect(clientIsTestSession(s, "LOVABLE-TEST-RV")).toBe(true);
    expect(clientIsTestSession(s, "AW-GRAFHAM")).toBe(false);
  });

  it("a real user (no test venues returned) is never a test session", () => {
    const s = { is_test_login: false, agent: null, test_venue_ids: [] };
    expect(clientIsTestSession(s, "AW-GRAFHAM")).toBe(false);
    expect(clientIsTestSession(s, null)).toBe(false);
  });

  it("calls my_test_status and never reads the table", async () => {
    rpc.mockResolvedValueOnce({ data: { is_test_login: true, agent: "lovable", test_venue_ids: ["LOVABLE-TEST-RV", "LOVABLE-TEST-SW"] }, error: null });
    const s = await loadTestStatus("user-a");
    expect(rpc).toHaveBeenCalledWith("my_test_status");
    expect(s).toEqual({ is_test_login: true, agent: "lovable", test_venue_ids: ["LOVABLE-TEST-RV", "LOVABLE-TEST-SW"] });
  });

  it("a failed call counts the session as a test session, and is asked again next time", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "network" } });
    expect(await isTestSessionFor("user-b", "AW-GRAFHAM")).toBe(true);
    rpc.mockResolvedValueOnce({ data: { is_test_login: false, agent: null, test_venue_ids: [] }, error: null });
    expect(await isTestSessionFor("user-b", "AW-GRAFHAM")).toBe(false);
  });
});
