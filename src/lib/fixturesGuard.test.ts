// Prompt 291 — master may mark and unmark test venues, never test logins; sindri is a third agent.
import { describe, expect, it } from "vitest";
import {
  checkFixtureRows, checkFixtureDeleteIds, checkFixtureDeleteTargets,
} from "../../supabase/functions/admin-upsert/fixtures_guard";
import { parsePurgeBody } from "../../supabase/functions/admin-purge-test-data/body";
import { hiddenVenueIds } from "./testFixtures";

describe("291 test_fixtures guard", () => {
  it("accepts a venue row", () => {
    expect(checkFixtureRows([{ kind: "venue", id: "SINDRI-PROBE", note: "probe", agent: "sindri" }]).ok).toBe(true);
  });
  it("refuses a user row, also when mixed with venue rows", () => {
    expect(checkFixtureRows([{ kind: "user", id: "x", agent: "sindri" }]).ok).toBe(false);
    expect(checkFixtureRows([{ kind: "venue", id: "A" }, { kind: "user", id: "x" }]).ok).toBe(false);
    expect(checkFixtureRows([{ id: "A" }]).ok).toBe(false);
  });
  it("refuses a delete that names a user fixture", () => {
    expect(checkFixtureDeleteIds(["SINDRI-PROBE"]).ok).toBe(true);
    expect(checkFixtureDeleteTargets([{ kind: "venue", id: "SINDRI-PROBE" }]).ok).toBe(true);
    expect(checkFixtureDeleteTargets([{ kind: "venue", id: "A" }, { kind: "user", id: "u1" }]).ok).toBe(false);
  });
});

describe("291 sindri is a third agent", () => {
  it("purge accepts sindri as a dry run by default and refuses owner", () => {
    expect(parsePurgeBody({ agent: "sindri" })).toEqual({ ok: true, agent: "sindri", dry_run: true });
    expect(parsePurgeBody({ agent: "owner" }).ok).toBe(false);
  });
  it("Sindri sees only his own test venues, and nobody else sees his", () => {
    const f = {
      users: ["s", "l"], venues: ["SV", "LV"],
      agents: { s: "sindri", l: "lovable", SV: "sindri", LV: "lovable" } as const,
    };
    expect([...hiddenVenueIds(f, "s")]).toEqual(["LV"]);
    expect([...hiddenVenueIds(f, "l")]).toEqual(["SV"]);
    expect([...hiddenVenueIds(f, "real-user")].sort()).toEqual(["LV", "SV"]);
  });
});
