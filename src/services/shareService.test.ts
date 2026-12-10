// Prompt 306 Task 1 — advice share links are written by the signed-in user, not an edge function.
import { describe, it, expect, vi, beforeEach } from "vitest";

const inserts: Array<Record<string, unknown>> = [];
const invoke = vi.fn();
let clashOnce = false;
let insertError: { code?: string; message: string } | null = null;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        inserts.push({ table, ...row });
        if (clashOnce) { clashOnce = false; return { error: { code: "23505", message: "duplicate" } }; }
        return { error: insertError };
      },
    }),
  },
}));

import { createShareLinks, newShareToken } from "@/services/shareService";

vi.stubGlobal("window", { location: { origin: "https://app.test" } });

beforeEach(() => { inserts.length = 0; invoke.mockReset(); clashOnce = false; insertError = null; });

describe("306: createShareLinks", () => {
  it("makes 32-character URL-safe tokens", () => {
    const a = newShareToken(), b = newShareToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(a).not.toBe(b);
  });
  it("inserts one shared_reports row per query and returns the tokens", async () => {
    const links = await createShareLinks(["q1", "q2"]);
    expect(inserts).toHaveLength(2);
    expect(inserts.map((r) => r.table)).toEqual(["shared_reports", "shared_reports"]);
    expect(inserts.map((r) => r.query_id)).toEqual(["q1", "q2"]);
    for (const r of inserts) {
      expect(r.created_by).toBe("user-1");
      expect(r.share_token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    }
    expect(links.map((l) => l.shareToken)).toEqual(inserts.map((r) => r.share_token));
    expect(links[0].shareUrl).toContain(`/share/${links[0].shareToken}`);
    expect(invoke).not.toHaveBeenCalled();
  });
  it("retries once with a new token on a clash", async () => {
    clashOnce = true;
    const links = await createShareLinks(["q1"]);
    expect(inserts).toHaveLength(2);
    expect(inserts[0].share_token).not.toBe(inserts[1].share_token);
    expect(links[0].shareToken).toBe(inserts[1].share_token);
  });
  it("fails when the database refuses the row (a query that is not the caller's)", async () => {
    insertError = { code: "42501", message: "new row violates row-level security policy" };
    await expect(createShareLinks(["someone-elses"])).rejects.toThrow();
  });
});
