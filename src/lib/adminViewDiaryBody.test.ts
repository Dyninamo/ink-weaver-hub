// Prompt 293 — admin-view-diary: strict body, limit capped at 500, two-step claim read from the token.
import { describe, expect, it } from "vitest";
import { parseViewBody, tokenAal } from "../../supabase/functions/admin-view-diary/body";

const A = "1590992b-b73b-409d-9062-88f7748ea7ff";
const S = "3f1c6331-b275-41a0-b729-4d39ff6589c1";
const token = (claims: object) => `Bearer h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;

describe("293 admin-view-diary body", () => {
  it("accepts the three actions with exactly their fields", () => {
    expect(parseViewBody({ action: "list_anglers" })).toEqual({ ok: true, action: "list_anglers", limit: 500 });
    expect(parseViewBody({ action: "list_sessions", angler_id: A, limit: 20 })).toEqual({ ok: true, action: "list_sessions", angler_id: A, limit: 20 });
    expect(parseViewBody({ action: "open_session", angler_id: A, session_id: S })).toEqual({ ok: true, action: "open_session", angler_id: A, session_id: S });
  });
  it("refuses any other key", () => {
    expect(parseViewBody({ action: "list_anglers", angler_id: A }).ok).toBe(false);
    expect(parseViewBody({ action: "list_sessions", angler_id: A, session_id: S }).ok).toBe(false);
    expect(parseViewBody({ action: "open_session", angler_id: A, session_id: S, limit: 5 }).ok).toBe(false);
    expect(parseViewBody({ action: "open_session", angler_id: A, session_id: S, recompute: true }).ok).toBe(false);
  });
  it("refuses unknown actions, missing ids and ids that are not uuids", () => {
    expect(parseViewBody({ action: "delete_session", angler_id: A }).ok).toBe(false);
    expect(parseViewBody({ action: "list_sessions" }).ok).toBe(false);
    expect(parseViewBody({ action: "open_session", angler_id: A }).ok).toBe(false);
    expect(parseViewBody({ action: "list_sessions", angler_id: "x' or 1=1" }).ok).toBe(false);
    expect(parseViewBody(null).ok).toBe(false);
  });
  it("caps the limit at 500", () => {
    expect(parseViewBody({ action: "list_anglers", limit: 100000 })).toEqual({ ok: true, action: "list_anglers", limit: 500 });
    expect(parseViewBody({ action: "list_anglers", limit: 0 }).ok).toBe(false);
  });
  it("reads the two-step claim; anything unreadable is not two-step", () => {
    expect(tokenAal(token({ aal: "aal2" }))).toBe("aal2");
    expect(tokenAal(token({ aal: "aal1" }))).toBe("aal1");
    expect(tokenAal(token({}))).toBeNull();
    expect(tokenAal("Bearer nonsense")).toBeNull();
    expect(tokenAal(null)).toBeNull();
  });
});
