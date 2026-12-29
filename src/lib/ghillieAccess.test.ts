// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { clearGhillieAccess, getAccess, setAccess, GHILLIE_ACCESS_KEY } from "./ghillieAccess";
beforeEach(() => localStorage.clear());
it("remembers each water and day independently", () => {
  setAccess("A", "2026-12-30", "boat");
  expect(getAccess("A", "2026-12-30")).toBe("boat");
  expect(getAccess("B", "2026-12-30")).toBeNull();
  expect(getAccess("A", "2026-12-31")).toBeNull();
  setAccess("B", "2026-12-30", "bank");
  expect(getAccess("B", "2026-12-30")).toBe("bank");
  expect(getAccess("A", "2026-12-30")).toBe("boat");
});
it("keeps only the last 30 and moves a changed choice to newest", () => {
  for (let i = 0; i < 30; i++) setAccess(`${i}`, "2026-12-30", "boat");
  setAccess("0", "2026-12-30", "bank");
  setAccess("30", "2026-12-30", "boat");
  expect(getAccess("1", "2026-12-30")).toBeNull();
  expect(getAccess("0", "2026-12-30")).toBe("bank");
  const rows = JSON.parse(localStorage.getItem(GHILLIE_ACCESS_KEY)!);
  expect(rows).toHaveLength(30);
  expect(rows.slice(-2)).toEqual([{ k: "0|2026-12-30", a: "bank" }, { k: "30|2026-12-30", a: "boat" }]);
});
it.each(["broken", "null", "{}", '[{"k":"A|2026-12-30","a":"other"}]', '[null]'])("broken storage reads none: %s", (raw) => {
  localStorage.setItem(GHILLIE_ACCESS_KEY, raw);
  expect(getAccess("A", "2026-12-30")).toBeNull();
  setAccess("A", "2026-12-30", "bank");
  expect(getAccess("A", "2026-12-30")).toBe("bank");
});
it("cleanup removes saved choices without other device values", () => {
  setAccess("A", "2026-12-30", "boat");
  localStorage.setItem("other", "keep");
  clearGhillieAccess();
  expect(getAccess("A", "2026-12-30")).toBeNull();
  expect(localStorage.getItem("other")).toBe("keep");
});
