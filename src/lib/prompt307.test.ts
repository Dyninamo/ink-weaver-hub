// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { buildLocationPopup, buildEventPopup, locationTypeKey } from "@/components/map/popupContent";
import { cleanLocations } from "../../supabase/functions/get-shared-report/locations";

const EVIL = "<img src=x onerror=alert(1)>";

describe("307 map popups are text, not markup", () => {
  it("a location named as an img tag renders as that text and creates no img", () => {
    const el = buildLocationPopup({ name: EVIL, description: "<script>alert(2)</script>", type: "hotSpot" });
    expect(el.querySelector("h3")!.textContent).toBe(EVIL);
    expect(el.querySelector("p")!.textContent).toBe("<script>alert(2)</script>");
    expect(el.querySelectorAll("img").length).toBe(0);
    expect(el.querySelectorAll("script").length).toBe(0);
  });

  it("the type label and colour come only from the three fixed types", () => {
    const el = buildLocationPopup({ name: "A", description: "", type: '"><img src=x>' });
    expect(el.querySelectorAll("img").length).toBe(0);
    expect(el.textContent).toContain("Hot Spot");
    expect(locationTypeKey("goodArea")).toBe("goodArea");
    expect(locationTypeKey("constructor")).toBe("hotSpot");
    expect(buildLocationPopup({ name: "A", type: "entryPoint" }).textContent).toContain("Entry Point");
  });

  it("a diary event summary renders as text", () => {
    const el = buildEventPopup("10:15", EVIL);
    expect(el.textContent).toContain(EVIL);
    expect(el.querySelectorAll("img").length).toBe(0);
  });
});

describe("307 get-shared-report rebuilds the locations", () => {
  it("strips markup, drops extra keys and cuts 30 items to 20", () => {
    const stored = Array.from({ length: 30 }, (_, i) => ({
      name: `<script>alert(${i})</script>`,
      description: `<img src=x onerror=alert(1)> by the dam`,
      type: i === 0 ? "goodArea" : "evil<type>",
      coordinates: [52.3, -0.3],
      html: "<b>x</b>",
      onerror: "alert(1)",
    }));
    const out = cleanLocations(stored);
    expect(out.length).toBe(20);
    for (const loc of out) {
      expect(Object.keys(loc).sort()).toEqual(["coordinates", "description", "name", "type"]);
      expect(loc.name).not.toMatch(/[<>]/);
      expect(loc.description).not.toMatch(/[<>]/);
    }
    expect(out[0].name).toBe("scriptalert(0)/script");
    expect(out[0].description).toBe("img src=x onerror=alert(1) by the dam");
    expect(out[0].type).toBe("goodArea");
    expect(out[1].type).toBe("hotSpot");
    expect(out[0].coordinates).toEqual([52.3, -0.3]);
  });

  it("caps lengths", () => {
    const [loc] = cleanLocations([{ name: "n".repeat(300), description: "d".repeat(900), coordinates: [1, 2] }]);
    expect(loc.name.length).toBe(100);
    expect(loc.description.length).toBe(500);
  });

  it("drops items without two finite in-range coordinates", () => {
    const out = cleanLocations([
      { name: "ok", coordinates: [52, -1] },
      { name: "no coords" },
      { name: "strings", coordinates: ["52", "-1"] },
      { name: "three", coordinates: [52, -1, 0] },
      { name: "lat range", coordinates: [91, 0] },
      { name: "lng range", coordinates: [0, 181] },
      { name: "nan", coordinates: [NaN, 0] },
      { name: "inf", coordinates: [0, Infinity] },
      null,
      "text",
    ]);
    expect(out.map((l) => l.name)).toEqual(["ok"]);
  });

  it("returns [] when the stored value is not an array", () => {
    expect(cleanLocations(null)).toEqual([]);
    expect(cleanLocations("<script>")).toEqual([]);
    expect(cleanLocations({ 0: { name: "x", coordinates: [1, 2] } })).toEqual([]);
  });
});
