import { describe, it, expect } from "vitest";
import { buildRequestVenueBody, formatDistance, isReservedName, newRequestId } from "./venueRequest";
import { parseRequestVenueBody } from "../../supabase/functions/request-venue/body";
import { findCandidates, similarity, haversineM, withoutTestOnly, type VenueRow } from "../../supabase/functions/request-venue/candidates";
import { isActionBody, parseActionBody, parseUpdateBody } from "../../supabase/functions/admin-update-venue-requests/body";
import { normalise } from "../../supabase/functions/_shared/venue_name";
import { pickUsableVenue } from "../../supabase/functions/_shared/venue_visibility";

const input = {
  name: "  Pitsford Water ", waterType: "stillwater" as const, county: "Northamptonshire",
  regionId: 4, latitude: 52.3, longitude: -0.9, postcode: " NN6 9SJ ",
};

describe("the PWA's request-venue body (296)", () => {
  it("sends the trimmed name, the pin, county, region and the postcode note", () => {
    expect(buildRequestVenueBody(input, "req_pwa_abc")).toEqual({
      request_id: "req_pwa_abc", source: "pwa", name: "Pitsford Water", water_type: "stillwater",
      latitude: 52.3, longitude: -0.9, county: "Northamptonshire", region_id: 4, notes: "postcode: NN6 9SJ",
    });
  });
  it("adds the angler's choice, and the service accepts every shape the form sends", () => {
    const confirm = buildRequestVenueBody(input, newRequestId("x"), { confirmVenueId: "AW-GRAFHAM" });
    const fresh = buildRequestVenueBody({ ...input, county: null, regionId: null, postcode: "" }, newRequestId("y"), { forceNew: true });
    expect(confirm.confirm_venue_id).toBe("AW-GRAFHAM");
    expect(fresh).toEqual({ request_id: "req_pwa_y", source: "pwa", name: "Pitsford Water", water_type: "stillwater", latitude: 52.3, longitude: -0.9, force_new: true });
    for (const b of [buildRequestVenueBody(input, "req_pwa_abc"), confirm, fresh]) expect(parseRequestVenueBody(b).ok).toBe(true);
  });
  it("words a distance", () => {
    expect(formatDistance(352)).toBe("350 m away");
    expect(formatDistance(2440)).toBe("2.4 km away");
    expect(formatDistance(null)).toBeNull();
  });
});

describe("request-venue input (296)", () => {
  const ok = { name: "Zzq Tarn", latitude: 64.1, longitude: -21.9, water_type: "stillwater" };
  const err = (b: unknown) => (parseRequestVenueBody(b) as { error?: string }).error ?? null;
  it("refuses Home and the other reserved names, in the form and in the service", () => {
    expect(isReservedName(" Home ")).toBe(true);
    expect(isReservedName("ab")).toBe(true);
    expect(isReservedName("Grafham Water")).toBe(false);
    expect(err({ ...ok, name: "Home" })).toBe("that name is reserved");
  });
  it("needs a pin for a new request but not to confirm a candidate", () => {
    expect(err({ name: "Zzq Tarn", water_type: "river" })).toBe("latitude and longitude are required");
    expect(err({ name: "Zzq Tarn", water_type: "river", confirm_venue_id: "UR-12345678" })).toBeNull();
  });
  it("refuses anything else", () => {
    expect(err({ ...ok, user_id: "x" })).toBe("unknown field(s): user_id");
    expect(err({ ...ok, latitude: 91 })).toMatch(/latitude/);
    expect(err({ ...ok, water_type: "canal" })).toMatch(/water_type/);
    expect(err({ ...ok, website_url: "http://x.example" })).toMatch(/https/);
    expect(err({ ...ok, request_id: "abc" })).toMatch(/request_id/);
    expect(err({ ...ok, source: "master" })).toMatch(/source/);
    expect(err({ ...ok, notes: "n".repeat(2001) })).toMatch(/notes/);
    expect(err({ ...ok, confirm_venue_id: "A-1", force_new: true })).toMatch(/not both/);
  });
  it("defaults the source to pwa and leaves the request id to the service", () => {
    const p = parseRequestVenueBody(ok);
    expect(p.ok && p.body.source).toBe("pwa");
    expect(p.ok && p.body.request_id).toBeNull();
  });
});

describe("candidates (296)", () => {
  const v = (venue_id: string, name: string, lat: number | null, lon: number | null, level = "stillwater", lifecycle = "active"): VenueRow =>
    ({ venue_id, name, full_name: name, level, latitude: lat, longitude: lon, lifecycle });
  const grafham = v("AW-GRAFHAM", "Grafham Water", 52.3, -0.3);
  const at: { latitude: number; longitude: number; water_type: "stillwater" | "river" } = { latitude: 52.3, longitude: -0.3, water_type: "stillwater" };
  const ids = (name: string, venues: VenueRow[], where = at, aliases: string[] = []) =>
    findCandidates({ name, ...where }, venues, new Set(aliases)).map((c) => `${c.venue_id}:${c.reason}`);

  it("keeps Icelandic and Welsh letters in the key", () => {
    expect(normalise("Laxá í Aðaldal")).toBe("laxá í aðaldal");
    expect(normalise("The Llyn Brân, Denbigh")).toBe("llyn brân");
  });
  it("finds the same name wherever the pin is, and a typo only near the pin", () => {
    expect(ids("grafham water", [grafham], { ...at, latitude: 55 })).toEqual(["AW-GRAFHAM:name"]);
    expect(similarity("grafam water", "grafham water")).toBeGreaterThanOrEqual(0.75);
    expect(ids("Grafam Water", [grafham])).toEqual(["AW-GRAFHAM:pin"]);
    expect(ids("Grafam Water", [grafham], { ...at, latitude: 52.33 })).toEqual(["AW-GRAFHAM:close_name"]);
    expect(ids("Grafam Water", [grafham], { ...at, latitude: 52.5 })).toEqual([]);
  });
  it("offers a venue within 250 m of the pin only for the same kind of water", () => {
    const near = { ...at, latitude: 52.3015 };
    expect(haversineM(52.3, -0.3, 52.3015, -0.3)).toBeLessThan(250);
    expect(ids("Something Else", [grafham], near)).toEqual(["AW-GRAFHAM:pin"]);
    expect(ids("Something Else", [grafham], { ...near, water_type: "river" })).toEqual([]);
    expect(ids("Something Else", [v("B-1", "Top Beat", 52.3, -0.3, "beat")], { ...near, water_type: "river" })).toEqual(["B-1:pin"]);
    expect(ids("Something Else", [grafham], { ...at, latitude: 52.303 })).toEqual([]);
  });
  it("orders alias, name, pin, close name, then distance, and returns five at most", () => {
    const many = [
      v("C-1", "Zzq Tarm", 52.31, -0.3), v("P-1", "Other Pool", 52.3005, -0.3), v("N-1", "Zzq Tarn", 53, -0.3),
      v("A-1", "Old Name", null, null), v("C-2", "Zzq Tarns", 52.305, -0.3), v("C-3", "Zzq Tar", 52.32, -0.3),
    ];
    expect(ids("Zzq Tarn", many, at, ["A-1"])).toEqual(["A-1:alias", "N-1:name", "P-1:pin", "C-2:close_name", "C-1:close_name"]);
  });
  it("marks provisional venues and never offers rejected or merged ones", () => {
    const list = [v("UR-00000001", "Zzq Tarn", 52.3, -0.3, "stillwater", "provisional"),
      v("UR-00000002", "Zzq Tarn", 52.3, -0.3, "stillwater", "rejected"), v("UR-00000003", "Zzq Tarn", 52.3, -0.3, "stillwater", "merged")];
    expect(findCandidates({ name: "Zzq Tarn", ...at }, list, new Set())).toEqual([
      { venue_id: "UR-00000001", name: "Zzq Tarn", level: "stillwater", distance_m: 0, reason: "name", provisional: true },
    ]);
  });
});

describe("who may use a venue a service looked up (296)", () => {
  const db = (requests: Array<{ provisional_venue_id: string; user_id: string }>) => ({
    from: () => {
      const f: Record<string, string> = {};
      const q: any = {
        select: () => q, eq: (c: string, val: string) => { f[c] = val; return q; }, limit: () => q,
        then: (ok: any) => Promise.resolve({ data: requests.filter((r) => r.provisional_venue_id === f.provisional_venue_id && r.user_id === f.user_id), error: null }).then(ok),
      };
      return q;
    },
  });
  const requests = [{ provisional_venue_id: "UR-1", user_id: "asker" }];
  it("a listed venue is for everyone; a provisional one only for an angler who asked for it", async () => {
    expect((await pickUsableVenue(db([]), [{ venue_id: "V-1", lifecycle: "active" }], "anyone"))?.venue_id).toBe("V-1");
    expect((await pickUsableVenue(db([]), [{ venue_id: "V-2", lifecycle: "dormant" }], null))?.venue_id).toBe("V-2");
    expect((await pickUsableVenue(db(requests), [{ venue_id: "UR-1", lifecycle: "provisional" }], "asker"))?.venue_id).toBe("UR-1");
    expect(await pickUsableVenue(db(requests), [{ venue_id: "UR-1", lifecycle: "provisional" }], "other")).toBeNull();
    expect(await pickUsableVenue(db(requests), [{ venue_id: "UR-1", lifecycle: "provisional" }], null)).toBeNull();
  });
  it("rejected and merged venues are for nobody, and a listed venue wins over a provisional namesake", async () => {
    expect(await pickUsableVenue(db(requests), [{ venue_id: "UR-1", lifecycle: "rejected" }, { venue_id: "UR-2", lifecycle: "merged" }], "asker")).toBeNull();
    expect((await pickUsableVenue(db(requests), [{ venue_id: "UR-1", lifecycle: "provisional" }, { venue_id: "V-1", lifecycle: "active" }], "asker"))?.venue_id).toBe("V-1");
  });
});

describe("what master may set on a request (296)", () => {
  const err = (b: unknown) => (parseUpdateBody(b) as { error?: string }).error ?? null;
  it("accepts the allowed fields", () => {
    expect(err({ rows: [{ request_id: "req_1", demand_users: 2, status: "approved", venue_id: "V-1", pulled_at: "2026-12-09T10:00:00Z", notes: null }] })).toBeNull();
    expect(err({ insert: [{ request_id: "req_m1", source: "passport", queried_name: "Old Name" }] })).toBeNull();
  });
  it("refuses the whole call for one field that is not allowed", () => {
    expect(err({ rows: [{ request_id: "req_1", demand_users: 2 }, { request_id: "req_2", user_id: "x" }] })).toMatch(/not allowed: user_id/);
    expect(err({ rows: [{ request_id: "req_1", decision: "approve" }] })).toMatch(/not allowed: decision/);
    expect(err({ insert: [{ request_id: "req_m1", source: "passport", queried_name: "x", user_id: "u" }] })).toMatch(/not allowed: user_id/);
    expect(err({ insert: [{ request_id: "req_m1", source: "pwa", queried_name: "x" }] })).toMatch(/master or passport/);
  });
  it("takes 500 rows and refuses 501", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ request_id: `req_${i}`, demand_users: 1 }));
    expect(err({ rows: rows(500) })).toBeNull();
    expect(err({ rows: rows(501) })).toMatch(/at most 500/);
    expect(err({ insert: rows(501) })).toMatch(/at most 500/);
  });
  it("refuses bad values and an empty call", () => {
    expect(err({ rows: [{ request_id: "req_1", status: "done" }] })).toMatch(/status/);
    expect(err({ rows: [{ request_id: "req_1", demand_users: -1 }] })).toMatch(/demand_users/);
    expect(err({ rows: [{ request_id: "req_1", pulled_at: "yesterday" }] })).toMatch(/timestamp/);
    expect(err({})).toBe("send rows or insert");
  });
});

describe("a test login's provisional venue (297)", () => {
  const at = { latitude: 64.1466, longitude: -21.9426, water_type: "stillwater" as const };
  const testTarn: VenueRow = { venue_id: "UR-aaaaaaaa", name: "Zzq Tarn", full_name: null, level: "stillwater", latitude: 64.1466, longitude: -21.9426, lifecycle: "provisional" };
  const realTarn: VenueRow = { ...testTarn, venue_id: "UR-bbbbbbbb", name: "Zzq Pool" };
  const offered = (callerIsTest: boolean) =>
    findCandidates({ name: "Zzq Tarn", ...at }, withoutTestOnly([testTarn, realTarn], ["UR-aaaaaaaa"], callerIsTest), new Set())
      .map((c) => c.venue_id);

  it("is not offered to a real angler standing next to it", () => {
    expect(offered(false)).toEqual(["UR-bbbbbbbb"]);
  });
  it("is offered to a test login", () => {
    expect(offered(true)).toContain("UR-aaaaaaaa");
  });
});

describe("master's venue actions (297)", () => {
  it("defaults to a dry run", () => {
    expect(parseActionBody({ action: "reject_venue", venue_id: "UR-1", reason: "not_a_fishery" }))
      .toEqual({ ok: true, action: "reject_venue", venue_id: "UR-1", reason: "not_a_fishery", dry_run: true });
    expect(parseActionBody({ action: "undo_reject_venue", log_id: 7, dry_run: false }))
      .toEqual({ ok: true, action: "undo_reject_venue", log_id: 7, dry_run: false });
  });
  it("refuses anything else", () => {
    expect(isActionBody({ rows: [] })).toBe(false);
    expect(isActionBody({ action: "x" })).toBe(true);
    for (const bad of [
      { action: "retire_venue", venue_id: "UR-1" },
      { action: "reject_venue", venue_id: "UR-1", reason: "because" },
      { action: "reject_venue", reason: "do_not_list" },
      { action: "reject_venue", venue_id: "UR-1", reason: "do_not_list", dry_run: "false" },
      { action: "reject_venue", venue_id: "UR-1", reason: "do_not_list", rows: [] },
      { action: "undo_reject_venue", log_id: "7" },
      { action: "undo_reject_venue", log_id: 1.5 },
    ]) expect(parseActionBody(bad).ok).toBe(false);
  });
});
