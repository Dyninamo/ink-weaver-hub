// Prompt 249 — diary uploads must write only the keys the client sent.
import { describe, it, expect } from "vitest";
import { groupBySameKeys, chunk } from "../../supabase/functions/_shared/group_rows";

describe("groupBySameKeys", () => {
  it("never puts rows with different key sets in the same upsert group", () => {
    const rows = [
      { id: "a", venue_id: "v1" },
      { id: "b" },
      { venue_id: "v2", id: "c" },
    ];
    const groups = groupBySameKeys(rows);
    expect(groups).toHaveLength(2);
    expect(groups[0].map((r) => r.id)).toEqual(["a", "c"]);
    expect(groups[1]).toEqual([{ id: "b" }]);
    for (const g of groups) {
      const sig = Object.keys(g[0]).sort().join(",");
      expect(g.every((r) => Object.keys(r).sort().join(",") === sig)).toBe(true);
    }
  });

  it("keeps a uniform batch as one group", () => {
    expect(groupBySameKeys([{ id: "a", x: 1 }, { id: "b", x: 2 }])).toHaveLength(1);
  });
});

describe("chunk", () => {
  it("splits 2000 ids into lookups of at most 200", () => {
    const parts = chunk(Array.from({ length: 2000 }, (_, i) => i), 200);
    expect(parts).toHaveLength(10);
    expect(parts.every((p) => p.length === 200)).toBe(true);
  });
});
