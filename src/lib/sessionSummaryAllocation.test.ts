import { describe, expect, it } from "vitest";
import { sessionClock, snapshotRelMinutes, summariseSession } from "../../supabase/functions/compute-session-summary/allocation";
import { snapshotClock } from "../../supabase/functions/poll-session-weather/clock";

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

// 298: a snapshot with its instant is placed by it; `time` is the clock where the weather is for.
describe("298: weather snapshots carry the instant", () => {
  const placed = (iso: string, offset: number, over: Record<string, unknown> = {}) => {
    const c = snapshotClock(Date.parse(iso), offset * 60);
    return { ...snap(c.time, over), observed_at: c.observed_at, utc_offset_min: c.utc_offset_min };
  };
  const rel = (session: { start_time: string }, log: any[]) => snapshotRelMinutes(log, sessionClock(session, [], log));

  it("writes the instant, the offset and the position's clock", () => {
    expect(snapshotClock(Date.parse("2026-07-10T10:20:00Z"), 0)).toEqual({ observed_at: "2026-07-10T10:20:00.000Z", utc_offset_min: 0, time: "10:20" });
    expect(snapshotClock(Date.parse("2026-07-10T10:20:00Z"), 3600).time).toBe("11:20");
    expect(snapshotClock(Date.parse("2026-07-10T23:50:00Z"), 3600).time).toBe("00:50");
    // no usable offset: the UK clock, as before
    expect(snapshotClock(Date.parse("2026-07-10T10:20:00Z"), undefined)).toMatchObject({ utc_offset_min: 60, time: "11:20" });
    expect(snapshotClock(Date.parse("2026-12-10T10:20:00Z"), "x")).toMatchObject({ utc_offset_min: 0, time: "10:20" });
  });

  it("(a) places Reykjavík snapshots in July 20 and 35 minutes after a 10:00Z start", () => {
    const session = { start_time: "2026-07-10T10:00:00Z", end_time: "2026-07-10T12:00:00Z" };
    const log = [placed("2026-07-10T10:20:00Z", 0), placed("2026-07-10T10:35:00Z", 0, { temp: 16 })];
    expect(log.map((s) => s.time)).toEqual(["10:20", "10:35"]);
    expect(rel(session, log)).toEqual([20, 35]);
    const r = summariseSession({ ...session, weather_log: log }, [
      catchEv("2026-07-10T10:30:00Z", "Diawl Bach", 12), catchEv("2026-07-10T10:40:00Z", "Diawl Bach", 12),
    ]);
    expect(r.weatherPeriods.map((p: any) => [p.start, p.end, p.fish_count])).toEqual([["10:00", "10:35", 1], ["10:35", "12:00", 1]]);
    // further into the hour the old rule read the same strings as UK summer time, an hour out
    const later = [placed("2026-07-10T10:40:00Z", 0), placed("2026-07-10T10:55:00Z", 0)];
    expect(rel(session, later)).toEqual([40, 55]);
    expect(rel(session, later.map(({ observed_at: _o, utc_offset_min: _u, ...old }) => old))).toEqual([-20, -5]);
  });

  it("(b) gives a UK July session the same answer as before", () => {
    const session = { start_time: "2026-07-10T10:00:00Z", end_time: "2026-07-10T12:00:00Z" };
    const events = [catchEv("2026-07-10T10:30:00Z", "Diawl Bach", 12), catchEv("2026-07-10T11:40:00Z", "Cormorant", 10)];
    const fresh = [placed("2026-07-10T10:20:00Z", 60), placed("2026-07-10T10:35:00Z", 60, { temp: 16 })];
    const old = [snap("11:20"), snap("11:35", { temp: 16 })];
    expect(fresh.map((s) => s.time)).toEqual(["11:20", "11:35"]);
    expect(rel(session, fresh)).toEqual(rel(session, old));
    const strip = (r: any) => JSON.parse(JSON.stringify(r, (k, v) => (k === "observed_at" || k === "utc_offset_min" ? undefined : v)));
    expect(strip(summariseSession({ ...session, weather_log: fresh }, events))).toEqual(strip(summariseSession({ ...session, weather_log: old }, events)));
  });

  it("(c) places an old UK-time entry and a new entry in one log, each by its own rule", () => {
    const session = { start_time: "2026-07-10T10:00:00Z", end_time: "2026-07-10T12:00:00Z" };
    expect(rel(session, [snap("11:20"), placed("2026-07-10T10:35:00Z", 60)])).toEqual([20, 35]);
    expect(rel(session, [placed("2026-07-10T10:20:00Z", 60), snap("11:35")])).toEqual([20, 35]);
  });
});
