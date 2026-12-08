import { describe, expect, it } from "vitest";
import { compareEventTime, formatEventTime } from "./eventTime";
import { summariseSession } from "../../supabase/functions/compute-session-summary/allocation";

describe("274: an event with no recorded time", () => {
  it("sorts after the timed events, then by sort_order", () => {
    const rows = [
      { id: "u2", event_time: null, sort_order: 2 },
      { id: "t2", event_time: "2026-06-01T11:00:00Z", sort_order: 9 },
      { id: "u1", event_time: null, sort_order: 1 },
      { id: "t1", event_time: "2026-06-01T10:00:00Z", sort_order: 8 },
    ];
    expect([...rows].sort(compareEventTime).map((r) => r.id)).toEqual(["t1", "t2", "u1", "u2"]);
  });

  it("shows no time rather than a placeholder", () => {
    expect(formatEventTime(null)).toBe("");
    expect(formatEventTime(undefined)).toBe("");
    expect(formatEventTime("2026-06-01T10:05:00Z")).toMatch(/^\d{2}:\d{2}$/);
  });

  it("is counted in the summary but put in no hour of the day", () => {
    const r = summariseSession(
      { start_time: null, end_time: null, created_at: "2026-06-01T03:00:00Z", duration_minutes: 480, weather_log: [] },
      [
        { event_type: "catch", event_time: null, sort_order: 1, fly_pattern: "Diawl Bach", fly_size: 12, style: "Nymph" },
        { event_type: "catch", event_time: null, sort_order: 2, fly_pattern: "Diawl Bach", fly_size: 12, style: "Nymph" },
      ],
    );
    expect(r.totalFish).toBe(2);
    expect(r.weatherPeriods).toHaveLength(1);
    expect(r.weatherPeriods[0].fish_count).toBe(2);
    expect(r.weatherPeriods[0].catch_by_hour).toEqual({});
    expect(r.weatherPeriods[0].duration_mins).toBe(480);
  });

  it("keeps the hour of a timed catch beside an untimed one", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T10:00:00Z", end_time: "2026-12-07T12:00:00Z", weather_log: [] },
      [
        { event_type: "catch", event_time: null, sort_order: 1, fly_pattern: "Buzzer", fly_size: 14, style: "Buzzer" },
        { event_type: "catch", event_time: "2026-12-07T10:30:00Z", sort_order: 2, fly_pattern: "Buzzer", fly_size: 14, style: "Buzzer" },
      ],
    );
    expect(r.totalFish).toBe(2);
    expect(r.weatherPeriods[0].catch_by_hour).toEqual({ "10": 1 });
  });
});
