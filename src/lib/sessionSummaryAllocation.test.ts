import { describe, expect, it } from "vitest";
import { summariseSession } from "../../supabase/functions/compute-session-summary/allocation";

// 270: every catch is counted, in a period, on the fly that caught it.
const snap = (time: string, over: Record<string, unknown> = {}) => ({
  time, temp: 6, wind_speed: 5, wind_dir: "SW", precip: 0, pressure: 1020, humidity: 80, ...over,
});
const catchEv = (t: string, fly: string | null, size: number | null, over: Record<string, unknown> = {}) => ({
  event_type: "catch", event_time: t, fly_pattern: fly, fly_size: size, style: "Buzzer", ...over,
});
const allFlies = (r: { weatherPeriods: any[] }) => r.weatherPeriods.flatMap((p) => p.flies);
const fishInPeriods = (r: { weatherPeriods: any[] }) => r.weatherPeriods.reduce((n, p) => n + p.fish_count, 0);

describe("270: session summary allocation", () => {
  it("counts a catch in the same minute as the session's end", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T22:31:00Z", end_time: "2026-12-07T22:32:50Z", duration_minutes: 2, weather_log: [] },
      [catchEv("2026-12-07T22:32:10Z", "Brass Black Diawl Bach", 12)],
    );
    expect(r.totalFish).toBe(1);
    expect(fishInPeriods(r)).toBe(1);
  });

  it("counts a catch before the first weather snapshot", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T10:00:00Z", end_time: "2026-12-07T12:00:00Z", weather_log: [snap("10:20"), snap("10:35")] },
      [catchEv("2026-12-07T10:05:00Z", "Diawl Bach", 12)],
    );
    expect(r.totalFish).toBe(1);
    expect(r.weatherPeriods[0].start).toBe("10:00");
    expect(r.weatherPeriods[0].fish_count).toBe(1);
  });

  it("counts a catch added after end_time", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T10:00:00Z", end_time: "2026-12-07T12:00:00Z", weather_log: [snap("10:00")] },
      [catchEv("2026-12-07T10:30:00Z", "Diawl Bach", 12), catchEv("2026-12-07T13:10:00Z", "Diawl Bach", 12)],
    );
    expect(r.totalFish).toBe(2);
    expect(fishInPeriods(r)).toBe(2);
  });

  it("keeps a session over midnight in order, with catches either side", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T23:30:00Z", end_time: "2026-12-08T00:45:00Z", weather_log: [snap("23:35"), snap("00:10")] },
      [catchEv("2026-12-07T23:50:00Z", "Zonker", 8), catchEv("2026-12-08T00:20:00Z", "Zonker", 8)],
    );
    expect(r.totalFish).toBe(2);
    expect(r.weatherPeriods).toHaveLength(1);
    expect(r.weatherPeriods[0]).toMatchObject({ start: "23:30", end: "00:45", duration_mins: 75, fish_count: 2 });
    expect(r.weatherPeriods[0].catch_by_hour).toEqual({ "23": 1, "0": 1 });
  });

  it("splits periods at a weather change after midnight and still counts both catches", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T23:30:00Z", end_time: "2026-12-08T00:45:00Z", weather_log: [snap("23:35"), snap("00:10", { temp: 1 })] },
      [catchEv("2026-12-07T23:50:00Z", "Zonker", 8), catchEv("2026-12-08T00:20:00Z", "Zonker", 8)],
    );
    expect(r.weatherPeriods.map((p) => [p.start, p.end, p.fish_count])).toEqual([["23:30", "00:10", 1], ["00:10", "00:45", 1]]);
    expect(r.totalFish).toBe(2);
  });

  it("credits each catch to the fly that caught it on a two-fly cast", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T21:55:00Z", end_time: "2026-12-07T22:06:41Z", weather_log: [] },
      [
        catchEv("2026-12-07T21:58:45Z", "Brass Black Diawl Bach", 12),
        catchEv("2026-12-07T22:01:05Z", "Brass Black Buzzer", 16),
      ],
    );
    const byFly = Object.fromEntries(allFlies(r).map((f) => [f.fly, f.catches]));
    expect(byFly).toEqual({ "Brass Black Diawl Bach": 1, "Brass Black Buzzer": 1 });
  });

  it("keeps the fly and style when a change records only the retrieve", () => {
    const r = summariseSession(
      { start_time: "2026-12-07T10:00:00Z", end_time: "2026-12-07T11:00:00Z", weather_log: [] },
      [
        catchEv("2026-12-07T10:10:00Z", "Diawl Bach", 12, { retrieve: "Figure of eight" }),
        { event_type: "change", event_time: "2026-12-07T10:20:00Z", retrieve: "Static", style: null, fly_pattern: null, fly_size: null },
      ],
    );
    expect(allFlies(r).map((f) => f.fly)).toEqual(["Diawl Bach"]);
    const techniques = r.weatherPeriods.flatMap((p) => p.techniques);
    expect(techniques.map((t) => t.technique)).toEqual(["Buzzer", "Buzzer"]);
    expect(techniques.map((t) => t.retrieve)).toEqual(["Figure of eight", "Static"]);
    expect(techniques.reduce((n, t) => n + t.minutes, 0)).toBe(60);
  });

  it("reads a summer weather log in UK local time", () => {
    const r = summariseSession(
      { start_time: "2026-06-01T09:00:00Z", end_time: "2026-06-01T11:00:00Z", weather_log: [snap("10:20")] },
      [catchEv("2026-06-01T09:05:00Z", "Diawl Bach", 12)],
    );
    expect(r.weatherPeriods[0]).toMatchObject({ start: "10:00", end: "12:00", fish_count: 1 });
    expect(r.weatherPeriods[0].catch_by_hour).toEqual({ "10": 1 });
  });
});
