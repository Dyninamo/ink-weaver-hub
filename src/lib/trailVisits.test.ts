// Prompt 282 Task 3 — the phone's snapToTrail cases, plus eventFixFields (Task 7)
// and the paged trail read (Task 2).
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ pages: [] as { from: number; to: number }[], total: 0, failAt: null as number | null }));
vi.mock("@/integrations/supabase/client", () => {
  const builder: any = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    range: (from: number, to: number) => {
      h.pages.push({ from, to });
      if (h.failAt != null && h.pages.length === h.failAt) {
        return Promise.resolve({ data: null, error: { message: "boom" } });
      }
      const n = Math.max(0, Math.min(to + 1, h.total) - from);
      const data = Array.from({ length: n }, (_, i) => ({
        timestamp: new Date(Date.UTC(2026, 5, 3, 10, 0, from + i)).toISOString(),
        latitude: 52.35, longitude: -1.28, accuracy: 8, sort_order: from + i,
      }));
      return Promise.resolve({ data, error: null });
    },
  };
  return { supabase: { from: () => builder, functions: { invoke: vi.fn() } } };
});
vi.mock("@/services/eventLogger", () => ({ logEvent: vi.fn() }));

import { findTrailVisits, snapRadiusForZoom } from "./trailVisits";
import { deriveFixFromTrail } from "./deriveFix";
import { eventFixFields } from "./useSessionTrailRecorder";
import { getSessionTrail, type TrailPoint } from "@/services/diaryService";
import { logEvent } from "@/services/eventLogger";

const LAT = 52.35;
const LON = -1.28;
const M = 1 / 110540;
const at = (min: number) => Date.UTC(2026, 5, 3, 10, min);
const fix = (min: number, northM: number): TrailPoint => ({
  timestamp: new Date(at(min)).toISOString(),
  latitude: LAT + northM * M,
  longitude: LON,
  accuracy: 8,
});
const outAndBack = [fix(0, 0), fix(10, 100), fix(20, 200), fix(30, 100), fix(40, 0)];
const tapNorth = (m: number) => ({ lat: LAT + m * M, lon: LON });

// A stand: 31 points, one every 61 s (± 1 s), each within 1 m of the tap.
function stand(moved: number[] = [], awayM = 60): TrailPoint[] {
  return Array.from({ length: 31 }, (_, i) => ({
    timestamp: new Date(at(0) + i * 61_000 + ((i % 3) - 1) * 1000).toISOString(),
    latitude: LAT + (moved.includes(i) ? awayM : (i % 2 ? 0.8 : -0.8)) * M,
    longitude: LON,
    accuracy: 8,
  }));
}

describe("findTrailVisits", () => {
  it("1. empty trail or a tap far away gives nothing", () => {
    expect(findTrailVisits([], tapNorth(0), 30)).toEqual([]);
    expect(findTrailVisits(null, tapNorth(0), 30)).toEqual([]);
    expect(findTrailVisits(outAndBack, tapNorth(1000), 30)).toEqual([]);
  });

  it("2. one pass gives one visit at the interpolated time", () => {
    const v = findTrailVisits(outAndBack.slice(0, 3), tapNorth(50), 30);
    expect(v).toHaveLength(1);
    expect(v[0].timeMs).toBe(at(5));
    expect(v[0].distanceM).toBeLessThan(0.5);
  });

  it("3. out and back gives two visits", () => {
    const v = findTrailVisits(outAndBack, tapNorth(150), 30);
    expect(v.map((x) => x.timeMs)).toEqual([at(15), at(25)]);
  });

  it("4. a stand is one visit, also with one or two stray fixes; a long absence makes two", () => {
    expect(findTrailVisits(stand(), tapNorth(0), 30)).toHaveLength(1);
    for (const i of [5, 15, 25, 29]) {
      expect(findTrailVisits(stand([i]), tapNorth(0), 30), `index ${i}`).toHaveLength(1);
    }
    for (const i of [5, 15, 25]) {
      expect(findTrailVisits(stand([i, i + 1]), tapNorth(0), 30), `indexes ${i}-${i + 1}`).toHaveLength(1);
    }
    expect(findTrailVisits(stand([11, 12, 13, 14, 15, 16, 17, 18, 19], 300), tapNorth(0), 30)).toHaveLength(2);
  });

  it("5. four points exactly on the tap are one visit at distance 0", () => {
    const pts = [0, 1, 2, 3].map((m) => fix(m, 0));
    const v = findTrailVisits(pts, tapNorth(0), 30);
    expect(v).toHaveLength(1);
    expect(v[0].distanceM).toBe(0);
  });

  it("6. the visit time fed back through deriveFixFromTrail lands on the tap", () => {
    const tap = { lat: LAT + 130 * M, lon: LON + 0.00005 };
    const v = findTrailVisits(outAndBack, tap, 30);
    expect(v.length).toBeGreaterThan(0);
    const back = deriveFixFromTrail(outAndBack, new Date(v[0].timeMs).toISOString());
    expect(Math.abs((back.latitude! - tap.lat) / M)).toBeLessThan(0.5);
  });

  it("7. the snap radius is 20 m to 300 m", () => {
    expect(snapRadiusForZoom(0.0001)).toBe(20);
    expect(snapRadiusForZoom(1)).toBe(300);
  });
});

describe("eventFixFields", () => {
  it("is empty without a fix and marks a live fix as gps", () => {
    expect(eventFixFields(null)).toEqual({});
    expect(
      eventFixFields({ latitude: 52.1, longitude: -1.2, accuracy: 9, timestamp: "2026-06-03T10:00:00Z" }),
    ).toEqual({ latitude: 52.1, longitude: -1.2, gps_accuracy: 9, position_source: "gps" });
  });
});

describe("getSessionTrail", () => {
  beforeEach(() => { h.pages.length = 0; h.failAt = null; vi.mocked(logEvent).mockClear(); });

  it("reads every page of a long trail", async () => {
    h.total = 2345;
    const t = await getSessionTrail("s");
    expect(t).toHaveLength(2345);
    expect(h.pages).toEqual([{ from: 0, to: 999 }, { from: 1000, to: 1999 }, { from: 2000, to: 2999 }]);
  });

  it("throws on an error instead of returning no track", async () => {
    h.total = 2500;
    h.failAt = 2;
    await expect(getSessionTrail("s")).rejects.toMatchObject({ message: "boom" });
  });

  it("stops at 20 pages and logs it", async () => {
    h.total = 50_000;
    const t = await getSessionTrail("s");
    expect(t).toHaveLength(20_000);
    expect(h.pages).toHaveLength(20);
    expect(logEvent).toHaveBeenCalledWith("trail.read_capped", expect.anything(), "s");
  });
});
