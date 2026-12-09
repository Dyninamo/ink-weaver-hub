import { describe, expect, it } from "vitest";
import {
  bestHours, buildDiaryDetail, buildPersonalRecord, diaryFactsLine, londonHour,
} from "../../supabase/functions/get-venue-advice/diary_detail";

const pt = (month: number, fly: string | null) => ({
  latitude: 52.3, longitude: -0.3, month, year: 2026, species: "Rainbow Trout", fly_name: fly,
  fly_size: 12, method: null, depth_zone: null, retrieve: null, line_type: null,
});
const dr = (depth: string, n: number, s: number) => ({
  depth_zone: depth, retrieve: "Slow", line_type: "Floating", n_catches: n, n_sessions: s,
});

// Prompt 284: shared diary detail and the caller's own record.
describe("venue advice diary detail (prompt 284)", () => {
  it("is null when all three reads return no rows", () => {
    expect(buildDiaryDetail([], [], [], 6)).toBeNull();
  });

  it("counts this month's flies, sums catches and takes the largest session count", () => {
    const d = buildDiaryDetail(
      [pt(6, "Zonker"), pt(6, "Zonker"), pt(6, "Diawl Bach"), pt(6, null), pt(7, "Snake")],
      [dr("Mid to deep", 5, 3), dr("Upper", 2, 4)],
      [{ hour_local: 15, n_catches: 1 }, { hour_local: 9, n_catches: 2 }],
      6,
    )!;
    expect(d.points).toHaveLength(5);
    expect(d.month_points).toBe(4);
    expect(d.month_flies).toEqual([{ fly: "Zonker", n: 2 }, { fly: "Diawl Bach", n: 1 }]);
    expect(d.n_catches).toBe(7);
    expect(d.n_sessions).toBe(4);
    expect(d.catch_times.map((t) => t.hour_local)).toEqual([9, 15]);
  });

  it("best hours: the 2-hour window with most catches, null under 3 timed catches", () => {
    expect(bestHours([{ hour_local: 9, n_catches: 2 }])).toBeNull();
    expect(bestHours([
      { hour_local: 9, n_catches: 2 }, { hour_local: 14, n_catches: 3 }, { hour_local: 15, n_catches: 2 },
    ])).toEqual({ from: 14, to: 15, n_catches: 5 });
  });

  it("reads a catch time as the UK local hour, and no time as none", () => {
    expect(londonHour("2026-06-10T13:30:00Z")).toBe(14); // BST
    expect(londonHour("2026-12-10T13:30:00Z")).toBe(13); // GMT
    expect(londonHour(null)).toBeNull();
  });

  it("personal record is null with no diary session at the venue", () => {
    expect(buildPersonalRecord([], [], 6, null)).toBeNull();
  });

  it("blends own and shared flies with K = 10: few visits, everyone's evidence leads", () => {
    const detail = buildDiaryDetail([pt(6, "Zonker"), pt(6, "Zonker"), pt(6, "Zonker"), pt(6, "Snake")], [], [], 6)!;
    const few = buildPersonalRecord(
      [{ id: "a", session_date: "2026-06-01" }],
      [{ session_id: "a", fly_pattern: "Snake", depth_zone: "Upper", event_time: null }],
      6, detail,
    )!;
    // Zonker: (1*0 + 10*0.75) / 11 = 0.682; Snake: (1*1 + 10*0.25) / 11 = 0.318
    expect(few.blended_flies).toEqual([
      { fly: "Zonker", score: 0.682, own_n: 0, shared_n: 3 },
      { fly: "Snake", score: 0.318, own_n: 1, shared_n: 1 },
    ]);

    const many = buildPersonalRecord(
      [{ id: "a", session_date: "2026-06-01" }],
      Array.from({ length: 40 }, () => ({ session_id: "a", fly_pattern: "Snake", depth_zone: "Upper", event_time: null })),
      6, detail,
    )!;
    expect(many.blended_flies[0].fly).toBe("Snake"); // (40*1 + 10*0.25) / 50 = 0.85
    expect(many.blended_flies[0].score).toBe(0.85);
  });

  it("counts sessions and catches in the advice month, in any year", () => {
    const r = buildPersonalRecord(
      [{ id: "a", session_date: "2025-06-01" }, { id: "b", session_date: "2026-07-01" }],
      [
        { session_id: "a", fly_pattern: "Snake", depth_zone: null, event_time: null },
        { session_id: "b", fly_pattern: null, depth_zone: "Upper", event_time: null },
      ],
      6, null,
    )!;
    expect([r.n_sessions, r.n_catches, r.n_sessions_month, r.n_catches_month]).toEqual([2, 2, 1, 1]);
    expect(r.flies).toEqual([{ fly: "Snake", n: 1 }]);
    expect(r.depths).toEqual([{ depth_zone: "Upper", n: 1 }]);
    expect(r.contrast).toBeNull(); // no shared detail
  });

  it("says where the angler differs from everyone, and nothing when they agree", () => {
    const detail = buildDiaryDetail([pt(6, "Zonker")], [dr("Mid to deep", 4, 2)], [], 6)!;
    const sess = [{ id: "a", session_date: "2026-06-01" }];
    const differ = buildPersonalRecord(sess,
      [{ session_id: "a", fly_pattern: "Snake", depth_zone: "Upper", event_time: null }], 6, detail)!;
    expect(differ.contrast).toBe(
      "Others have caught on a Zonker at Mid to deep this month; most of your fish here came on a Snake at Upper.");
    const same = buildPersonalRecord(sess,
      [{ session_id: "a", fly_pattern: "zonker", depth_zone: "Mid to deep", event_time: null }], 6, detail)!;
    expect(same.contrast).toBeNull();
    const noCatch = buildPersonalRecord(sess, [], 6, detail)!;
    expect(noCatch.contrast).toBeNull();
  });

  it("writes one line of diary facts with the counts they rest on", () => {
    const d = buildDiaryDetail([pt(6, "Zonker")], [dr("not_recorded", 4, 2)],
      [{ hour_local: 14, n_catches: 3 }], 6)!;
    expect(diaryFactsLine(d, 6)).toBe(
      "Diary catches at this venue in June: 4 fish from 2 sessions; flies: Zonker (1); depth/retrieve: not recorded, Slow, Floating (4); most catches 14:00-16:00.");
  });
});
