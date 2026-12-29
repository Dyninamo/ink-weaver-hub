import { describe, expect, it } from "vitest";
import { diaryLines } from "./diaryLines";
import type { VenueAdviceResponse } from "@/services/adviceService";
type Detail = NonNullable<VenueAdviceResponse["diary_detail"]>;
const base: Detail = { n_catches: 3, n_sessions: 2, points: [], month_points: 0, month_flies: [], depth_retrieve: [], catch_times: [], best_hours: null };

describe("phone diary wording", () => {
  it("explains missing shared diaries", () => {
    expect(diaryLines(null, "December").summary).toBe("Not enough diaries here yet: no angler has shared a catch at this water.");
  });
  it("warns that two sessions are only a hint", () => {
    expect(diaryLines(base, "December")).toMatchObject({
      summary: "3 fish from 2 sessions logged here in December.",
      thin: "Only 2 sessions so far: take these as a hint, not a pattern.",
    });
  });
  it("omits unrecorded method parts", () => {
    expect(diaryLines({ ...base, depth_retrieve: [{ depth_zone: "not_recorded", retrieve: "not_recorded", line_type: "Floating", n_catches: 2, n_sessions: 1 }] }, "December").methods).toEqual(["Floating line: 2 fish"]);
  });
  it("includes the last hour and timed fish denominator", () => {
    expect(diaryLines({ ...base, best_hours: { from: 11, to: 12, n_catches: 5 }, catch_times: [{ hour_local: 11, n_catches: 5 }, { hour_local: 15, n_catches: 2 }] }, "December").bestHours).toBe("11:00 to 13:00: 5 of 7 timed fish this month.");
  });
  it("explains insufficient timed catches", () => {
    expect(diaryLines(base, "December").bestHours).toBe("Not enough timed catches this month to pick out the best hours.");
  });
  it("lists flies with catch counts", () => {
    expect(diaryLines({ ...base, month_flies: [{ fly: "Cat's Whisker", n: 4 }, { fly: "Diawl Bach", n: 2 }] }, "December").flies).toBe("Cat's Whisker (4), Diawl Bach (2)");
  });
});
