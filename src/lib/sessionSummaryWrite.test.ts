import { describe, expect, it } from "vitest";
import {
  writeSessionSummary, refreshFigures, parseSessionIds, MAX_SESSION_IDS,
} from "../../supabase/functions/_shared/session_summary_write";
import { fixturesFromRows } from "../../supabase/functions/_shared/test_fixtures";

// A small in-memory stand-in for the service-role client: only the calls the writer makes.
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

describe("278: figures follow a session that moves or goes", () => {
  it("a first summary refreshes only the venue the session is at", async () => {
    const db = fakeDb({ venues_new: venues, session_events: [catchEvent] });
    const r = await writeSessionSummary(db, session("Water A"), noFixtures);
    expect(r.status).toBe("written");
    expect(r.totalFish).toBe(1);
    expect(db.tables.session_summaries[0].venue_id).toBe("V-A");
    expect(r.affected).toEqual([{ userId: OWNER, venueId: "V-A" }]);
  });

  it("a session that moves venue refreshes the venue it left as well as the one it joined", async () => {
    const db = fakeDb({
      venues_new: venues, session_events: [catchEvent],
      session_summaries: [{ id: "sum-1", session_id: "s-1", user_id: OWNER, venue_id: "V-A" }],
    });
    const r = await writeSessionSummary(db, session("water b"), noFixtures);
    expect(db.tables.session_summaries).toHaveLength(1);
    expect(db.tables.session_summaries[0].venue_id).toBe("V-B");
    expect(r.oldVenueId).toBe("V-A");
    expect(r.affected).toEqual([{ userId: OWNER, venueId: "V-B" }, { userId: OWNER, venueId: "V-A" }]);

    await refreshFigures(db, r.affected);
    expect(db.rpcs).toEqual([
      { fn: "recompute_angler_venue_stats", args: { p_user: OWNER, p_venue: "V-B" } },
      { fn: "recompute_angler_venue_stats", args: { p_user: OWNER, p_venue: "V-A" } },
      { fn: "recompute_venue_stats", args: { p_venue: "V-B" } },
      { fn: "recompute_venue_stats", args: { p_venue: "V-A" } },
    ]);
  });

  it("a session moved to Home loses its summary, and the venue it left is refreshed", async () => {
    const db = fakeDb({
      venues_new: venues,
      session_summaries: [{ id: "sum-1", session_id: "s-1", user_id: OWNER, venue_id: "V-B" }],
    });
    const r = await writeSessionSummary(db, session("Home"), noFixtures);
    expect(r.status).toBe("practice");
    expect(r.summaryDeleted).toBe(true);
    expect(db.tables.session_summaries).toHaveLength(0);
    expect(r.affected).toEqual([{ userId: OWNER, venueId: "V-B" }]);
  });

  it("a session whose name matches no venue loses its summary the same way", async () => {
    const db = fakeDb({
      venues_new: venues,
      session_summaries: [{ id: "sum-1", session_id: "s-1", user_id: OWNER, venue_id: "V-A" }],
    });
    const r = await writeSessionSummary(db, session("Nowhere Pond"), noFixtures);
    expect(r.status).toBe("no_venue");
    expect(db.tables.session_summaries).toHaveLength(0);
    expect(r.affected).toEqual([{ userId: OWNER, venueId: "V-A" }]);
  });

  it("a Home session with no summary changes nothing", async () => {
    const db = fakeDb({ venues_new: venues });
    const r = await writeSessionSummary(db, session("Home"), noFixtures);
    expect(r.summaryDeleted).toBe(false);
    expect(r.affected).toEqual([]);
  });

  it("a test session keeps its summary but refreshes no shared figure, at either venue", async () => {
    const fixtures = fixturesFromRows([{ kind: "user", id: OWNER }]);
    const db = fakeDb({
      venues_new: venues, session_events: [catchEvent],
      session_summaries: [{ id: "sum-1", session_id: "s-1", user_id: OWNER, venue_id: "V-A" }],
    });
    const r = await writeSessionSummary(db, session("Water B"), fixtures);
    expect(r.testSession).toBe(true);
    expect(db.tables.session_summaries[0].venue_id).toBe("V-B");
    expect(r.affected).toEqual([]);
  });
});

describe("278: batch-recompute session_ids", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  it("is not given when the field is absent", () => {
    expect(parseSessionIds(undefined)).toEqual({ ok: true, given: false });
  });

  it("takes at most 200 ids", () => {
    const p = parseSessionIds(Array.from({ length: 201 }, (_, i) => id(i)));
    expect(MAX_SESSION_IDS).toBe(200);
    expect(p).toMatchObject({ ok: true, given: true, requested: 201 });
    if (p.ok && p.given) expect(p.ids).toHaveLength(200);
  });

  it("reports an id that is not a session id instead of throwing", () => {
    const p = parseSessionIds([id(1), "not-an-id", id(1)]);
    expect(p).toEqual({ ok: true, given: true, requested: 2, ids: [id(1)], invalid: ["not-an-id"] });
  });

  it("refuses anything that is not a list of strings", () => {
    expect(parseSessionIds("abc").ok).toBe(false);
    expect(parseSessionIds([1, 2]).ok).toBe(false);
  });
});
