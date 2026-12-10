// Prompt 281 — rod tree helpers and the set-up read from a rod's events.
import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/services/eventLogger", () => ({ logEvent: () => {} }));

import { setupFromEvents, type RodStartRow, type SessionEvent } from "@/services/diaryService";
import {
  groupTree, lastUsedRig, recentRigs, rigToSetup, sameRig, sameLine, rigWriteBacks,
  type TreeLine, type TreeRig,
} from "@/services/rodTree";

const line = (over: Partial<TreeLine> = {}): TreeLine => ({
  id: "L1", rod_weight: 7, rod_length_ft: 10, line_profile: "Di-3", name: "Di-3",
  retired_at: null, updated_at: "2026-12-01T00:00:00Z", ...over,
});
const rig = (over: Partial<TreeRig> = {}): TreeRig => ({
  id: "R1", line_id: "L1", name: "Buzzer 3-fly", leader_id: 4, leader_material: "fluoro",
  leader_length_ft: 15, leader_strength_lb: 8, fly_count: 3, style: "Buzzer",
  last_flies: null, last_flies_at: null, last_used_at: null, retired_at: null,
  updated_at: "2026-12-01T00:00:00Z", ...over,
});
const ev = (over: Record<string, unknown>): SessionEvent => ({
  id: String(over.sort_order ?? Math.random()), session_id: "S", event_type: "change",
  event_time: null, sort_order: 0, flies_on_cast: null, change_to: null, change_from: null,
  style: null, line_type: null, rig: null, retrieve: null, spot: null, depth_zone: null,
  ...over,
} as unknown as SessionEvent);

const START: RodStartRow = {
  rod_index: 0, style: "Buzzer", line_profile: "Floating", dropper_count: 1,
  flies_on_cast: { point: { pattern: "Diawl Bach", size: 12 }, top: { pattern: "Buzzer", size: 14 } },
};

describe("281 Task 4 — a rod's set-up is read from its own events", () => {
  it("starts from the rod's row when it has no events", () => {
    const s = setupFromEvents(START, [], 0);
    expect(s.style).toBe("Buzzer");
    expect(s.line_type).toBe("Floating");
    expect(s.dropper_count).toBe(1);
    expect(s.flies_on_cast).toEqual({ point: { pattern: "Diawl Bach", size: 12 }, top: { pattern: "Buzzer", size: 14 } });
  });

  it("a change on rod 1 does not change rod 0", () => {
    const events = [ev({
      rod_index: 1, event_time: "2026-12-08T10:00:00Z", sort_order: 1, style: "Lure", line_type: "Di-7",
      flies_on_cast: { point: { pattern: "Cat's Whisker", size: 10 } }, change_to: { style: "Lure" },
    })];
    const rod0 = setupFromEvents(START, events, 0);
    expect(rod0.style).toBe("Buzzer");
    expect(rod0.line_type).toBe("Floating");
    expect(rod0.flies_on_cast?.point.pattern).toBe("Diawl Bach");
    const rod1 = setupFromEvents({ ...START, rod_index: 1 }, events, 1);
    expect(rod1.style).toBe("Lure");
    expect(rod1.line_type).toBe("Di-7");
    expect(rod1.flies_on_cast).toEqual({ point: { pattern: "Cat's Whisker", size: 10 } });
  });

  it("counts an event with no rod_index as rod 0", () => {
    const events = [ev({ event_time: "2026-12-08T10:00:00Z", sort_order: 1, line_type: "Midge tip" })];
    expect(setupFromEvents(START, events, 0).line_type).toBe("Midge tip");
    expect(setupFromEvents({ ...START, rod_index: 1 }, events, 1).line_type).toBe("Floating");
  });

  it("with `at` before a change returns the set-up before it", () => {
    const events = [ev({
      rod_index: 0, event_time: "2026-12-08T11:00:00Z", sort_order: 1, line_type: "Di-3",
      change_to: { line_type: "Di-3" }, flies_on_cast: { point: { pattern: "Blob", size: 10 } },
    })];
    const before = setupFromEvents(START, events, 0, "2026-12-08T10:59:59Z");
    expect(before.line_type).toBe("Floating");
    expect(before.flies_on_cast?.point.pattern).toBe("Diawl Bach");
    const after = setupFromEvents(START, events, 0, "2026-12-08T11:00:00Z");
    expect(after.line_type).toBe("Di-3");
    expect(after.flies_on_cast).toEqual({ point: { pattern: "Blob", size: 10 } });
  });

  it("a correction change event with only fly_pattern leaves the cast from the catch event", () => {
    const corrected = { point: { pattern: "Cormorant", size: 10 }, top: { pattern: "Buzzer", size: 14 } };
    const events = [
      ev({ rod_index: 0, event_type: "catch", event_time: "2026-12-08T12:00:00.000Z", sort_order: 1, flies_on_cast: corrected, fly_pattern: "Cormorant" }),
      ev({ rod_index: 0, event_type: "change", event_time: "2026-12-08T12:00:00.500Z", sort_order: 2, fly_pattern: "Cormorant", fly_size: 10, change_to: { fly: { pattern: "Cormorant", size: 10 } } }),
    ];
    expect(setupFromEvents(START, events, 0).flies_on_cast).toEqual(corrected);
  });

  it("takes droppers from the newest change_to.droppers, else the row", () => {
    const events = [
      ev({ rod_index: 0, event_time: "2026-12-08T10:00:00Z", sort_order: 1, change_to: { droppers: 2 } }),
      ev({ rod_index: 0, event_time: "2026-12-08T11:00:00Z", sort_order: 2, change_to: { droppers: 0 } }),
      ev({ rod_index: 0, event_type: "catch", event_time: "2026-12-08T12:00:00Z", sort_order: 3 }),
    ];
    expect(setupFromEvents(START, events, 0).dropper_count).toBe(0);
    expect(setupFromEvents(START, events, 0, "2026-12-08T10:30:00Z").dropper_count).toBe(2);
    expect(setupFromEvents(START, [], 0).dropper_count).toBe(1);
  });
});

describe("281 Task 1 — rigToSetup reads both fly shapes", () => {
  it("reads the phone's shape (name / displayName, hookSize)", () => {
    const s = rigToSetup(line(), rig({ last_flies: {
      point: { name: "Diawl Bach", hookSize: 12 },
      middle: { displayName: "Black Buzzer", hookSize: "14" },
      top: { displayName: "" },
      d1: { name: "Not on a 3-fly cast", hookSize: 10 },
    } }));
    expect(s.flies).toEqual({ point: { name: "Diawl Bach", size: 12 }, middle: { name: "Black Buzzer", size: 14 } });
  });

  it("reads the PWA's session shape ({ pattern, size })", () => {
    const s = rigToSetup(line(), rig({ fly_count: 2, last_flies: {
      point: { pattern: "Cormorant", size: 10 }, top: { pattern: "Blob", size: null },
    } }));
    expect(s.flies).toEqual({ point: { name: "Cormorant", size: 10 }, top: { name: "Blob", size: null } });
  });

  it("takes rod and line from the line, leader, fly count and style from the rig", () => {
    const s = rigToSetup(line({ rod_weight: 0, rod_length_ft: 9.5, line_profile: "Floating" }), rig());
    expect(s).toMatchObject({
      rodWeight: 0, rodLengthFt: 9.5, lineProfile: "Floating", leaderId: 4, leaderMaterial: "fluoro",
      leaderLengthFt: 15, leaderStrengthLb: 8, flyCount: 3, style: "Buzzer", flies: {},
    });
  });
});

describe("281 Task 1 — sameRig ignores flies and name", () => {
  const setup = rigToSetup(line(), rig());

  it("is the same rig with other flies, another name and style in another case", () => {
    const other = rig({ name: "Something else", style: "  buzzer ", last_flies: { point: { pattern: "Blob", size: 10 } } });
    const otherFlies = { ...setup, flies: { point: { name: "Cormorant", size: 12 } } };
    expect(sameRig(other, otherFlies)).toBe(true);
    expect(sameRig(rig({ style: null }), { ...setup, style: null })).toBe(true);
  });

  it("differs on leader, fly count or style", () => {
    expect(sameRig(rig({ leader_id: 5 }), setup)).toBe(false);
    expect(sameRig(rig({ leader_material: "nylon" }), setup)).toBe(false);
    expect(sameRig(rig({ leader_length_ft: 12 }), setup)).toBe(false);
    expect(sameRig(rig({ leader_strength_lb: 6 }), setup)).toBe(false);
    expect(sameRig(rig({ fly_count: 2 }), setup)).toBe(false);
    expect(sameRig(rig({ style: "Lure" }), setup)).toBe(false);
    expect(sameRig(rig({ style: null }), setup)).toBe(false);
  });

  it("sameLine compares weight, length and profile ignoring case", () => {
    expect(sameLine(line(), { rodWeight: 7, rodLengthFt: 10, lineProfile: " di-3 " })).toBe(true);
    expect(sameLine(line(), { rodWeight: 7, rodLengthFt: 9.5, lineProfile: "Di-3" })).toBe(false);
    expect(sameLine(line({ line_profile: null }), { rodWeight: 7, rodLengthFt: 10, lineProfile: null })).toBe(true);
  });
});

describe("281 Task 1 — tree order and last used rig", () => {
  it("orders weights and lengths ascending with unknown last, rigs by last use", () => {
    const lines = [
      line({ id: "a", rod_weight: null, rod_length_ft: null, name: "Floating" }),
      line({ id: "b", rod_weight: 7, rod_length_ft: null, name: "Floating" }),
      line({ id: "c", rod_weight: 7, rod_length_ft: 10, name: "Midge tip" }),
      line({ id: "d", rod_weight: 7, rod_length_ft: 10, name: "Di-3" }),
      line({ id: "e", rod_weight: 5, rod_length_ft: 9, name: "Floating" }),
      line({ id: "gone", rod_weight: 3, rod_length_ft: 8, name: "Floating", retired_at: "2026-12-01T00:00:00Z" }),
    ];
    const rigs = [
      rig({ id: "never", line_id: "d", name: "Never used" }),
      rig({ id: "old", line_id: "d", name: "Old", last_used_at: "2026-11-01T00:00:00Z" }),
      rig({ id: "new", line_id: "d", name: "New", last_used_at: "2026-12-01T00:00:00Z" }),
    ];
    const tree = groupTree(lines, rigs);
    expect(tree.map((w) => w.rod_weight)).toEqual([5, 7, null]);
    expect(tree[1].rods.map((r) => r.rod_length_ft)).toEqual([10, null]);
    expect(tree[1].rods[0].lines.map((l) => l.line.name)).toEqual(["Di-3", "Midge tip"]);
    expect(tree[1].rods[0].lines[0].rigs.map((r) => r.id)).toEqual(["new", "old", "never"]);
    expect(lastUsedRig(tree)?.rig.id).toBe("new");
    expect(lastUsedRig(groupTree(lines, [rig({ line_id: "d" })]))).toBeNull();
  });
});

describe("305 Task 1 — the last three rigs used", () => {
  const lines = [
    line({ id: "a", rod_weight: 7, rod_length_ft: 10, name: "Di-3" }),
    line({ id: "b", rod_weight: 5, rod_length_ft: 9, name: "Floating" }),
  ];
  const used = (id: string, line_id: string, day: string) =>
    rig({ id, line_id, name: id, last_used_at: `2026-12-${day}T09:00:00Z` });

  it("gives the newest three of four used rigs, newest first, across lines", () => {
    const tree = groupTree(lines, [
      used("r1", "a", "01"), used("r4", "b", "04"), used("r2", "a", "02"), used("r3", "b", "03"),
    ]);
    const got = recentRigs(tree);
    expect(got.map((x) => x.rig.id)).toEqual(["r4", "r3", "r2"]);
    expect(got.map((x) => x.line.id)).toEqual(["b", "b", "a"]);
    expect(got[0].rig.id).toBe(lastUsedRig(tree)?.rig.id);
  });

  it("leaves out a retired rig and a rig never used", () => {
    const tree = groupTree(lines, [
      used("r1", "a", "01"),
      rig({ id: "retired", line_id: "a", name: "retired", last_used_at: "2026-12-09T09:00:00Z", retired_at: "2026-12-09T10:00:00Z" }),
      rig({ id: "never", line_id: "b", name: "never" }),
    ]);
    expect(recentRigs(tree).map((x) => x.rig.id)).toEqual(["r1"]);
  });

  it("is empty when no rig has been used, and honours n", () => {
    expect(recentRigs(groupTree(lines, [rig({ id: "never", line_id: "a" })]))).toEqual([]);
    const tree = groupTree(lines, [used("r1", "a", "01"), used("r2", "a", "02")]);
    expect(recentRigs(tree, 1).map((x) => x.rig.id)).toEqual(["r2"]);
  });
});

describe("281 Task 6 — a rig keeps the last flies unless the rod left the rig", () => {
  const rod = { ...START, angler_rig_id: "R1" };

  it("hands back the rod's final cast", () => {
    const final = { point: { pattern: "Blob", size: 10 }, top: { pattern: "Buzzer", size: 14 } };
    const events = [ev({ rod_index: 0, event_time: "2026-12-08T12:00:00Z", sort_order: 1, flies_on_cast: final, change_to: { position: "point", fly_pattern: "Blob" } })];
    expect(rigWriteBacks([rod], events)).toEqual([{ rigId: "R1", rodIndex: 0, flies: final }]);
  });

  it("skips a rod whose style, line, leader or droppers were changed", () => {
    for (const key of ["style", "line_type", "leader", "droppers"]) {
      const events = [ev({ rod_index: 0, event_time: "2026-12-08T12:00:00Z", sort_order: 1, change_to: { [key]: key === "droppers" ? 2 : "x" } })];
      expect(rigWriteBacks([rod], events)).toEqual([{ rigId: "R1", rodIndex: 0, skipped: key }]);
    }
  });

  it("ignores a rod with no rig and another rod's changes", () => {
    const events = [ev({ rod_index: 1, event_time: "2026-12-08T12:00:00Z", sort_order: 1, change_to: { style: "Lure" } })];
    const out = rigWriteBacks([rod, { ...START, rod_index: 1, angler_rig_id: null }], events);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ rigId: "R1", rodIndex: 0 });
    expect("flies" in out[0]).toBe(true);
  });
});
