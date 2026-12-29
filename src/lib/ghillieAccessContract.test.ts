import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const code = readFileSync("supabase/functions/ask-ghillie/index.ts", "utf8");
const expression = code.match(/needsAccess = (parsed\.needs_access[^;]+);/)![1];
const guard = new Function("parsed", "advice", "access", `return ${expression};`);
it.each([
  [true, true, null, true], [true, false, null, false], [true, null, null, false],
  [true, true, "boat", false], [true, true, "bank", false], [false, true, null, false], ["true", true, null, false],
])("clarification guard: request %s boats %s access %s → %s", (request, boats, access, expected) => {
  expect(guard({ needs_access: request }, { boats }, access)).toBe(expected);
});
it("returns clarification in both success paths and removes chips", () => {
  expect(code.match(/needs_access: needsAccess/g)).toHaveLength(2);
  expect(code).toContain("if (needsAccess) chips = [];");
  expect(code).toContain("let needsAccess = false;");
});
