import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const code = readFileSync("supabase/functions/ask-ghillie/index.ts", "utf8");
const expression = code.match(/\n        needsAccess = ([^;]+);/)![1];
const guard = new Function("parsed", "advice", "access", `return ${expression};`);
it.each([
  [true, true, null, false], [true, false, null, false], [true, null, null, false],
  [true, true, "boat", false], [true, true, "bank", false], [false, true, null, false], ["true", true, null, false],
])("clarification disabled: request %s boats %s access %s → %s", (request, boats, access, expected) => {
  expect(guard({ needs_access: request }, { boats }, access)).toBe(expected);
});
it("retains false compatibility fields in both success paths without a rule answer or chip removal", () => {
  expect(code.match(/needs_access: needsAccess/g)).toHaveLength(2);
  expect(code).not.toContain("if (needsAccess) chips = [];");
  expect(code).not.toContain('model: "rule"');
  expect(code).not.toContain("isHoursQuestion(question)");
  const assignments = [...code.matchAll(/(?:let )?needsAccess = ([^;]+);/g)];
  expect(assignments).toHaveLength(3);
  for (const [, value] of assignments) expect(new Function(`return ${value};`)()).toBe(false);
  expect(code).toContain("let needsAccess = false;");
});
