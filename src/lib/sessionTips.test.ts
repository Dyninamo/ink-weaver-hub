import { describe, expect, it } from "vitest";
import { writeSessionSummary } from "../../supabase/functions/_shared/session_summary_write";
import { fixturesFromRows } from "../../supabase/functions/_shared/test_fixtures";
type Row = Record<string, any>;
function fakeDb(tables: Record<string, Row[]>) {
  const rpcs: Array<{ fn: string; args: Row }> = [];
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    let filters: Array<(r: Row) => boolean> = [];
    let op: "select" | "delete" | "upsert" = "select";
    let payload: Row | null = null;
    const run = () => {
      if (op === "delete") {
        const gone = rows.filter((r) => filters.every((f) => f(r)));
        tables[table] = rows.filter((r) => !gone.includes(r));
        return { data: gone, error: null };
      }
      if (op === "upsert") {
        const i = rows.findIndex((r) => r.session_id === payload!.session_id);
        const row = { id: i >= 0 ? rows[i].id : `sum-${rows.length + 1}`, ...payload };
        if (i >= 0) rows[i] = row; else rows.push(row);
        return { data: [row], error: null };
      }
      return { data: rows.filter((r) => filters.every((f) => f(r))), error: null };
    };
    const q: any = {
      select: () => q,
      eq: (c: string, v: any) => { filters.push((r) => r[c] === v); return q; },
      ilike: (c: string, v: string) => { filters.push((r) => String(r[c] ?? "").toLowerCase() === v.toLowerCase()); return q; },
      order: () => q,
      limit: () => q,
      delete: () => { op = "delete"; return q; },
      upsert: (p: Row) => { op = "upsert"; payload = p; return q; },
      maybeSingle: async () => { const r = run(); return { data: r.data[0] ?? null, error: null }; },
      single: async () => { const r = run(); return { data: r.data[0] ?? null, error: r.data[0] ? null : { message: "no rows" } }; },
      then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  return { from, rpc: async (fn: string, args: Row) => { rpcs.push({ fn, args }); return { data: {}, error: null }; }, rpcs, tables };
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const noFixtures = fixturesFromRows([]);
const venues = [{ venue_id: "V-A", name: "Water A" }, { venue_id: "V-B", name: "Water B" }];
const session = (venue_name: string) => ({
  id: "s-1", user_id: OWNER, venue_name, session_date: "2026-12-08", duration_minutes: 120,
  start_time: "2026-12-08T10:00:00Z", end_time: "2026-12-08T12:00:00Z", weather_log: [],
});
const catchEvent = { id: "e-1", session_id: "s-1", event_type: "catch", event_time: "2026-12-08T11:00:00Z", sort_order: 1 };


describe("316 tips never affect summaries", () => {
  it("keeps totals, setup changes, allocation and fallback weather identical", async () => {
    const catchWithWeather = { ...catchEvent, event_temp: 8, event_wind_speed: 4 };
    const tip = { id: "tip", session_id: "s-1", event_type: "tip", event_time: "2026-12-08T10:30:00Z", sort_order: 0, event_temp: 100, event_wind_speed: 100, change_to: { fly: "WRONG" }, tip_kind: "weather" };
    const first = fakeDb({ venues_new: venues, session_events: [catchWithWeather] });
    const second = fakeDb({ venues_new: venues, session_events: [tip, catchWithWeather] });
    await writeSessionSummary(first, session("Water A"), noFixtures);
    await writeSessionSummary(second, session("Water A"), noFixtures);
    expect(second.tables.session_summaries[0]).toEqual(first.tables.session_summaries[0]);
    expect(second.tables.session_summaries[0].total_fish).toBe(1);
  });
});
