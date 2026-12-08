import { describe, expect, it } from "vitest";
import { orFilter, parsePurgeBody } from "../../supabase/functions/admin-purge-test-data/body";

// 273: admin-purge-test-data takes an agent and a dry_run flag, nothing else.
describe("273: purge request body", () => {
  it("dry_run defaults to true", () => {
    expect(parsePurgeBody({ agent: "lovable" })).toEqual({ ok: true, agent: "lovable", dry_run: true });
  });
  it("accepts claude and lovable with an explicit dry_run", () => {
    expect(parsePurgeBody({ agent: "claude", dry_run: false })).toEqual({ ok: true, agent: "claude", dry_run: false });
  });
  it("refuses any other agent", () => {
    expect(parsePurgeBody({ agent: "owner" }).ok).toBe(false);
    expect(parsePurgeBody({}).ok).toBe(false);
    expect(parsePurgeBody(null).ok).toBe(false);
  });
  it("refuses a dry_run that is not true or false", () => {
    expect(parsePurgeBody({ agent: "lovable", dry_run: "false" }).ok).toBe(false);
    expect(parsePurgeBody({ agent: "lovable", dry_run: 0 }).ok).toBe(false);
  });
  it("refuses ids in the request: users and venues come from test_fixtures only", () => {
    expect(parsePurgeBody({ agent: "lovable", user_id: "x" }).ok).toBe(false);
    expect(parsePurgeBody({ agent: "lovable", venue_ids: ["AW-GRAFHAM"] }).ok).toBe(false);
  });
  it("an agent with no fixtures matches nothing", () => {
    expect(orFilter([["user_id", []], ["venue_id", []]])).toBeNull();
    expect(orFilter([["user_id", ["u"]], ["venue_id", []]])).toBe('user_id.in.("u")');
  });
});
