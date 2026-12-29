import { describe, expect, it } from "vitest";
import { isOn, featureOn, moreGroups } from "./features";

describe("feature visibility", () => {
  it.each([
    ["live", false, true], ["test", false, false], ["test", true, true], ["hidden", true, false],
  ] as const)("%s in development=%s is visible=%s", (state, dev, expected) => {
    expect(isOn(state, dev)).toBe(expected);
  });
  it("shows saved rigs in production", () => expect(featureOn("rigs", false)).toBe(true));
  it("keeps stats hidden even in development", () => expect(featureOn("stats", true)).toBe(false));
  it("returns only Tackle and Account and settings with their live routes", () => {
    expect(moreGroups(false).map((g) => ({ title: g.title, ids: g.features.map((f) => f.id) }))).toEqual([
      { title: "Tackle", ids: ["rigs"] },
      { title: "Account and settings", ids: ["settings", "delete_account"] },
    ]);
  });
});
