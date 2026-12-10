// Prompt 306 Task 3 — saving a set-up that matches an existing rig is a use, not an edit.
import { describe, it, expect, vi } from "vitest";

const updates: Array<Record<string, unknown>> = [];
const LINE = {
  id: "L1", rod_weight: 7, rod_length_ft: 10, line_profile: "Di-3", name: "Di-3",
  retired_at: null, updated_at: "2026-12-01T00:00:00Z",
};
const RIG = {
  id: "R1", line_id: "L1", name: "Buzzer 3-fly", leader_id: 4, leader_material: "fluoro",
  leader_length_ft: 15, leader_strength_lb: 8, fly_count: 3, style: "Buzzer",
  last_flies: null, last_flies_at: null, last_used_at: null, retired_at: null,
  updated_at: "2026-12-01T00:00:00Z",
};

vi.mock("@/services/eventLogger", () => ({ logEvent: () => {} }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    let updated: Record<string, unknown> | null = null;
    const rows = table === "angler_lines" ? [LINE] : [RIG];
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "order", "in"]) q[m] = () => q;
    q.update = (patch: Record<string, unknown>) => { updated = patch; updates.push({ table, ...patch }); return q; };
    q.insert = () => { throw new Error("no insert expected"); };
    q.single = async () => ({ data: { ...RIG, ...(updated ?? {}) }, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok);
    return q;
  };
  return { supabase: { from: (t: string) => chain(t) } };
});

import { rigToSetup, saveToTree } from "@/services/rodTree";

describe("306 Task 3 — the matching-rig save", () => {
  it("sends last_used_at but not updated_at", async () => {
    const setup = rigToSetup(LINE as never, RIG as never);
    const res = await saveToTree("user-1", setup, "Buzzer 3-fly", false);
    expect(res.created).toBe(false);
    expect(updates).toHaveLength(1);
    expect(updates[0].table).toBe("angler_rigs");
    expect(updates[0]).toHaveProperty("last_used_at");
    expect(updates[0]).not.toHaveProperty("updated_at");
  });
});
