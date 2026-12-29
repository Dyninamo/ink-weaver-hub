import { describe, it, expect } from "vitest";
import { aboutLinks, OBJECTION } from "./legal";
describe("phone legal wording", () => {
  it("provides four links in phone order", () => expect(aboutLinks().map(l => l.key)).toEqual(["privacy", "terms", "support", "delete"]));
  it("dates the objection on the UK display", () => expect(OBJECTION.objectedTitle("2026-12-16T15:43:00Z")).toBe("You objected to sharing your catches on 16 December 2026"));
  it.each([null, "x"])("handles an absent or invalid date: %s", at => expect(OBJECTION.objectedTitle(at)).toBe("You have objected to sharing your catches"));
});
