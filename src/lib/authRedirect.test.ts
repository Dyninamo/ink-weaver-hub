import { describe, it, expect } from "vitest";
import { safeRedirect } from "@/lib/authRedirect";

describe("safeRedirect (303)", () => {
  it("keeps a path inside the app", () => {
    expect(safeRedirect("/diary")).toBe("/diary");
    expect(safeRedirect("/diary/abc?tab=map")).toBe("/diary/abc?tab=map");
  });
  it("refuses another site or nothing", () => {
    expect(safeRedirect("https://evil.example/x")).toBeNull();
    expect(safeRedirect("//evil.example/x")).toBeNull();
    expect(safeRedirect("/\\evil.example")).toBeNull();
    expect(safeRedirect("")).toBeNull();
    expect(safeRedirect(null)).toBeNull();
  });
});
