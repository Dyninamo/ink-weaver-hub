// Prompt 310 Task 2.5 — the rules and step order of delete-account, and the forecast wording.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  checkBody, mustRefuse, runDelete, listFiles, emptyPrefix, sweepOrphans, PAGE,
  type BucketApi, type DeleteDeps,
} from "../../supabase/functions/delete-account/logic";
import { positionUtcOffsetSeconds } from "../../supabase/functions/poll-session-weather/clock";
import { forecastTempText } from "@/services/weatherService";
import { outcomeOf } from "@/services/accountDeletion";

const UID = "1ada04f4-c2d6-46b6-8e3b-5c6ca01c04e5";

/** A bucket held in memory: paths -> true. list() returns one level, folders without their files. */
function fakeBuckets(files: Record<string, string[]>, fail: { list?: string; remove?: string } = {}) {
  const store = new Map(Object.entries(files).map(([b, paths]) => [b, new Set(paths)]));
  const api: BucketApi = {
    async list(bucket, prefix, limit, offset) {
      if (fail.list === bucket) throw new Error("list failed");
      const seen = new Map<string, boolean>();
      for (const p of store.get(bucket) ?? []) {
        if (prefix && !p.startsWith(prefix + "/")) continue;
        const rest = prefix ? p.slice(prefix.length + 1) : p;
        const [head, ...tail] = rest.split("/");
        seen.set(head, tail.length > 0);
      }
      return [...seen].sort().slice(offset, offset + limit).map(([name, isFolder]) => ({ name, isFolder }));
    },
    async remove(bucket, paths) {
      if (fail.remove === bucket) throw new Error("remove failed");
      for (const p of paths) store.get(bucket)?.delete(p);
    },
  };
  return { api, store };
}

function deps(over: Partial<DeleteDeps> = {}, files: Record<string, string[]> = {}) {
  const calls: string[] = [];
  const b = fakeBuckets({ "notable-fish": [], "diary-logs": [], ...files });
  const base: DeleteDeps = {
    userId: UID,
    buckets: ["notable-fish", "diary-logs"],
    storage: {
      list: (bucket, prefix, limit, offset) => { if (!calls.includes(`storage`) || calls[calls.length - 1] !== "storage") calls.push("storage"); return b.api.list(bucket, prefix, limit, offset); },
      remove: b.api.remove,
    },
    refused: async () => false,
    dryRun: async () => { calls.push("dry_run"); return { sessions_kept: 3, sessions_deleted: 2 }; },
    hasEmailIdentity: async () => true,
    checkPassword: async (p) => { calls.push("password"); return p === "right"; },
    rpcDelete: async (_s, shared) => { calls.push(`rpc:${shared}`); return { deletion_id: "d1", sessions_kept: shared ? 0 : 3, sessions_deleted: shared ? 5 : 2 }; },
    deleteLogin: async () => { calls.push("login"); },
    stampLogin: async () => { calls.push("stamp"); },
    log: () => {},
  };
  return { d: { ...base, ...over }, calls, store: b.store };
}
const OK = { confirm: "DELETE", source: "app", password: "right" };

describe("310 delete-account: the body", () => {
  it("a missing or wrong confirm and a bad source are 400", () => {
    expect(checkBody({ source: "app" })).toMatchObject({ ok: false, status: 400, error: "confirm_required" });
    expect(checkBody({ confirm: "delete", source: "app" })).toMatchObject({ ok: false, status: 400 });
    expect(checkBody({ confirm: "DELETE", source: "phone" })).toMatchObject({ ok: false, status: 400, error: "bad_source" });
    expect(checkBody({ confirm: "DELETE" })).toMatchObject({ ok: false, status: 400 });
    expect(checkBody(null)).toMatchObject({ ok: false, status: 400 });
    expect(checkBody([])).toMatchObject({ ok: false, status: 400 });
  });
  it("dry_run needs no confirm; delete_shared is true only when sent as true", () => {
    expect(checkBody({ dry_run: true })).toEqual({ ok: true, mode: "dry_run", source: "app" });
    expect(checkBody({ ...OK, source: "web" })).toEqual({ ok: true, mode: "delete", source: "web", password: "right", deleteShared: false });
    expect(checkBody({ ...OK, delete_shared: "true" })).toMatchObject({ deleteShared: false });
    expect(checkBody({ ...OK, delete_shared: true })).toMatchObject({ deleteShared: true });
  });
  it("a bad body makes no call", async () => {
    for (const body of [{ source: "app" }, { confirm: "DELETE", source: "x" }, { confirm: "nope", source: "web" }]) {
      const t = deps();
      expect((await runDelete(t.d, body)).status).toBe(400);
      expect(t.calls).toEqual([]);
    }
  });
  it("dry_run returns the two counts and deletes nothing", async () => {
    const t = deps();
    expect(await runDelete(t.d, { dry_run: true, source: "web" })).toEqual({ status: 200, body: { sessions_kept: 3, sessions_deleted: 2 } });
    expect(t.calls).toEqual(["dry_run"]);
  });
});

describe("310 delete-account: who is refused", () => {
  it("admins and the claude / lovable test logins; not sindri, not an angler", () => {
    expect(mustRefuse({ isAdmin: true, fixtureAgent: null })).toBe(true);
    expect(mustRefuse({ isAdmin: false, fixtureAgent: "claude" })).toBe(true);
    expect(mustRefuse({ isAdmin: false, fixtureAgent: "lovable" })).toBe(true);
    expect(mustRefuse({ isAdmin: false, fixtureAgent: "sindri" })).toBe(false);
    expect(mustRefuse({ isAdmin: false, fixtureAgent: null })).toBe(false);
  });
  it("a refused account gets 409 before anything else, even a dry run", async () => {
    const t = deps({ refused: async () => true });
    expect((await runDelete(t.d, OK)).status).toBe(409);
    expect((await runDelete(t.d, { dry_run: true })).status).toBe(409);
    expect(t.calls).toEqual([]);
  });
});

describe("310 delete-account: the step order", () => {
  it("storage, database, storage, login", async () => {
    const t = deps({}, { "diary-logs": [`${UID}/s1/app.log`] });
    const r = await runDelete(t.d, OK);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ deleted: true, deletion_id: "d1", sessions_kept: 3, sessions_deleted: 2, files_removed: { "notable-fish": 0, "diary-logs": 1 } });
    expect(t.calls).toEqual(["password", "storage", "rpc:false", "storage", "login", "stamp"]);
  });
  it("a wrong password is 401 wrong_password and nothing is touched", async () => {
    const t = deps();
    expect(await runDelete(t.d, { ...OK, password: "wrong" })).toEqual({ status: 401, body: { error: "wrong_password" } });
    expect(t.calls).toEqual(["password"]);
  });
  it("an account with no email identity needs no password", async () => {
    const t = deps({ hasEmailIdentity: async () => false });
    expect((await runDelete(t.d, { confirm: "DELETE", source: "web" })).status).toBe(200);
    expect(t.calls).not.toContain("password");
  });
  it("a storage error is 502 with the bucket and stops before the database", async () => {
    const calls: string[] = [];
    const b = fakeBuckets({ "notable-fish": [`${UID}/a.jpg`], "diary-logs": [] }, { remove: "notable-fish" });
    const t = deps({ storage: b.api, rpcDelete: async () => { calls.push("rpc"); throw new Error("x"); }, deleteLogin: async () => { calls.push("login"); } });
    expect(await runDelete(t.d, OK)).toEqual({ status: 502, body: { error: "storage", bucket: "notable-fish" } });
    expect(calls).toEqual([]);
  });
  it("a missing bucket counts zero and does not fail account deletion", async () => {
    const t = deps({ buckets: ["gone"], storage: { list: async () => { throw Object.assign(new Error("Bucket not found"), { statusCode: "404" }); }, remove: async () => { throw new Error("must not remove"); } } });
    const r = await runDelete(t.d, OK);
    expect(r.status).toBe(200); expect(r.body.files_removed).toEqual({ gone: 0 });
  });
  it("the orphan sweep skips a missing bucket", async () => {
    expect(await sweepOrphans({ list: async () => { throw Object.assign(new Error("Bucket not found"), {status:404}); }, remove: async () => {} }, ["gone"], async () => new Set())).toEqual({gone:0});
  });
  it("a database error is 500 and stops before the second storage pass and the login", async () => {
    const t = deps({ rpcDelete: async () => { t.calls.push("rpc"); throw new Error("x"); } });
    expect(await runDelete(t.d, OK)).toEqual({ status: 500, body: { error: "Internal error" } });
    expect(t.calls).toEqual(["password", "storage", "rpc"]);
  });
  it("a login error is 500 and no time is stamped", async () => {
    const t = deps({ deleteLogin: async () => { t.calls.push("login"); throw new Error("x"); } });
    expect((await runDelete(t.d, OK)).status).toBe(500);
    expect(t.calls).not.toContain("stamp");
  });
  it("delete_shared: true reaches the database and gives an empty kept list", async () => {
    const t = deps();
    const r = await runDelete(t.d, { ...OK, delete_shared: true });
    expect(t.calls).toContain("rpc:true");
    expect(r.body).toMatchObject({ sessions_kept: 0, sessions_deleted: 5 });
  });
});

describe("310 delete-account: the storage walk", () => {
  it("walks every level and leaves the user's folder empty, other folders alone", async () => {
    const b = fakeBuckets({ "diary-logs": [`${UID}/a.jpg`, `${UID}/s1/app.log`, `${UID}/s1/deep/x.log`, "other-user/s9/app.log"] });
    expect((await listFiles(b.api, "diary-logs", UID)).sort()).toEqual([`${UID}/a.jpg`, `${UID}/s1/app.log`, `${UID}/s1/deep/x.log`]);
    expect(await emptyPrefix(b.api, "diary-logs", UID)).toBe(3);
    expect([...b.store.get("diary-logs")!]).toEqual(["other-user/s9/app.log"]);
  });
  it("pages past 1,000 files", async () => {
    const many = Array.from({ length: PAGE + 5 }, (_, i) => `${UID}/f${String(i).padStart(5, "0")}.log`);
    const b = fakeBuckets({ "diary-logs": many });
    expect(await emptyPrefix(b.api, "diary-logs", UID)).toBe(PAGE + 5);
    expect(b.store.get("diary-logs")!.size).toBe(0);
  });
  it("the sweep empties only folders that are no user's, and reads the users after the folders", async () => {
    const b = fakeBuckets({ "diary-logs": ["gone/s1/app.log", "here/s1/app.log"], avatars: ["gone/me.png"] });
    const order: string[] = [];
    const api: BucketApi = { list: (...a) => { order.push("list"); return b.api.list(...a); }, remove: b.api.remove };
    const removed = await sweepOrphans(api, ["diary-logs", "avatars"], async () => { order.push("users"); return new Set(["here"]); });
    expect(removed).toEqual({ "diary-logs": 1, avatars: 1 });
    expect([...b.store.get("diary-logs")!]).toEqual(["here/s1/app.log"]);
    expect(order.indexOf("users")).toBeGreaterThan(order.indexOf("list"));
    expect(order.slice(0, 2)).toEqual(["list", "list"]);
  });
  it("a failed read of the users deletes nothing", async () => {
    const b = fakeBuckets({ "diary-logs": ["gone/s1/app.log"] });
    await expect(sweepOrphans(b.api, ["diary-logs"], async () => { throw new Error("x"); })).rejects.toThrow();
    expect(b.store.get("diary-logs")!.size).toBe(1);
  });
});

describe("310: small rules", () => {
  it("the hash is the SHA-256 hex of the lower-case id", () => {
    // the same value the migration's check block compares delete_account's expression with
    expect(createHash("sha256").update(UID.toUpperCase().toLowerCase(), "utf8").digest("hex"))
      .toBe("05900c4b7ae84d929e0aa81da179c9877f364b41dc958353eb83cea2a20c07b3");
  });
  it("the screen's reading of each answer", () => {
    expect(outcomeOf({ status: 200, data: { deleted: true } }).kind).toBe("deleted");
    expect(outcomeOf({ status: 401, data: { error: "wrong_password" } }).kind).toBe("wrong_password");
    expect(outcomeOf({ status: 401, data: { error: "not_signed_in" } }).kind).toBe("not_signed_in");
    expect(outcomeOf({ status: 502, data: {} }).kind).toBe("failed");
    expect(outcomeOf({ status: 500, data: {} }).kind).toBe("failed");
    expect(outcomeOf(null).kind).toBe("no_answer");
  });
  it("forecast temperature: one figure for three days, then a range", () => {
    const d = { temp_max_c: 9.4, temp_min_c: 5.6, temp_avg_c: 7.2 };
    expect(forecastTempText(d, 0)).toBe("7°C");
    expect(forecastTempText(d, 2)).toBe("7°C");
    expect(forecastTempText(d, 3)).toBe("6–9°C");
    expect(forecastTempText({ temp_max_c: null, temp_min_c: 2, temp_avg_c: null }, 4)).toBe("");
  });
  it("the clock at a position: UK clock in Britain, UTC in Iceland, the longitude elsewhere", () => {
    const summer = Date.parse("2026-07-01T12:00:00Z"), winter = Date.parse("2026-12-11T12:00:00Z");
    expect(positionUtcOffsetSeconds(52.3, -0.3, summer)).toBe(3600);
    expect(positionUtcOffsetSeconds(52.3, -0.3, winter)).toBe(0);
    expect(positionUtcOffsetSeconds(64.1, -21.9, summer)).toBe(0);
    expect(positionUtcOffsetSeconds(45.5, -111, winter)).toBe(-7 * 3600);
  });
});
