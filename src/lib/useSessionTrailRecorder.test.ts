// Prompt 265 — the web trail recorder keeps the whole trail and never drops points on a
// failed upload. The hook is driven here without a DOM: React's hooks are replaced by
// minimal stand-ins (effects run at once; their clean-ups are the "unmount").
import { describe, it, expect, vi, beforeEach } from "vitest";

const cleanups: Array<() => void> = [];
vi.mock("react", () => ({
  useRef: (v: unknown) => ({ current: v }),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => {
    const c = fn();
    if (typeof c === "function") cleanups.push(c);
  },
}));

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { useSessionTrailRecorder } from "./useSessionTrailRecorder";

let store: Map<string, string>;
let emit: (lat: number, lon: number, isoTime: string) => void;

function mount(sid: string) {
  return useSessionTrailRecorder(sid);
}
async function unmount() {
  while (cleanups.length) cleanups.pop()!();
  await Promise.resolve();
  await Promise.resolve();
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const sentFor = (sid: string) =>
  invoke.mock.calls.filter((c) => (c[1] as any).body.session_id === sid).map((c) => (c[1] as any).body.points);
const stored = (sid: string) => JSON.parse(store.get(`trail:v1:${sid}`) ?? "null");

beforeEach(() => {
  cleanups.length = 0;
  invoke.mockReset();
  invoke.mockResolvedValue({ data: { ok: true }, error: null });
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; },
  });
  vi.stubGlobal("navigator", {
    geolocation: {
      watchPosition: (ok: (p: unknown) => void) => {
        emit = (latitude, longitude, isoTime) =>
          ok({ coords: { latitude, longitude, accuracy: 5, altitude: null }, timestamp: Date.parse(isoTime) });
        return 1;
      },
      clearWatch: () => {},
    },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("useSessionTrailRecorder (265)", () => {
  it("the end-of-session upload carries the points from before and after a remount", async () => {
    mount("s1");
    emit(52.3, -0.3, "2026-12-07T09:00:00Z");
    emit(52.301, -0.3, "2026-12-07T09:01:00Z");
    await unmount(); // the angler opens another page

    expect(sentFor("s1").at(-1)).toHaveLength(2);
    expect(stored("s1")).toHaveLength(2); // a non-final upload keeps the local copy

    const rec = mount("s1"); // and comes back
    emit(52.302, -0.3, "2026-12-07T09:02:00Z");
    await rec.flush({ final: true });

    const last = sentFor("s1").at(-1);
    expect(last).toHaveLength(3);
    expect(last[0].timestamp).toBe("2026-12-07T09:00:00.000Z");
    expect(stored("s1")).toBeNull(); // only the final upload, once it succeeded, clears it
  });

  it("a failed upload keeps every point, and they go with the next upload", async () => {
    const rec = mount("s2");
    emit(52.3, -0.3, "2026-12-07T09:00:00Z");
    emit(52.301, -0.3, "2026-12-07T09:01:00Z");

    invoke.mockResolvedValueOnce({ data: null, error: new Error("HTTP 500") }); // invoke does not throw
    await rec.flush({ final: true });
    expect(stored("s2")).toHaveLength(2);

    emit(52.302, -0.3, "2026-12-07T09:02:00Z");
    await rec.flush({ final: true });
    expect(sentFor("s2").at(-1)).toHaveLength(3);
    expect(stored("s2")).toBeNull();
  });

  it("points recorded before a page reload are still there and are uploaded at the end", async () => {
    store.set("trail:v1:s3", JSON.stringify([
      { timestamp: "2026-12-07T09:00:00.000Z", latitude: 52.3, longitude: -0.3, accuracy: 5, altitude: null },
    ]));
    const rec = mount("s3"); // a fresh page: memory is empty, storage is not
    emit(52.31, -0.3, "2026-12-07T09:05:00Z");
    await rec.flush({ final: true });
    expect(sentFor("s3").at(-1).map((p: any) => p.timestamp)).toEqual([
      "2026-12-07T09:00:00.000Z",
      "2026-12-07T09:05:00.000Z",
    ]);
  });

  it("sends nothing when nothing was captured", async () => {
    const rec = mount("s4");
    await rec.flush({ final: true });
    expect(sentFor("s4")).toHaveLength(0);
  });

  it("sends a trail left behind by another session whole, then clears it", async () => {
    const recent = new Date(Date.now() - 3600_000).toISOString();
    store.set("trail:v1:old", JSON.stringify([
      { timestamp: recent, latitude: 1, longitude: 1, accuracy: null, altitude: null },
      { timestamp: recent, latitude: 2, longitude: 2, accuracy: null, altitude: null },
    ]));
    store.set("trail:v1:cur", JSON.stringify([
      { timestamp: recent, latitude: 3, longitude: 3, accuracy: null, altitude: null },
    ]));
    mount("cur");
    await settle();
    expect(sentFor("old")).toEqual([[expect.anything(), expect.anything()]]);
    expect(stored("old")).toBeNull();
    expect(sentFor("cur")).toHaveLength(0); // never the current session's key
    expect(stored("cur")).toHaveLength(1);
  });

  it("keeps a leftover trail whose upload failed, unless its last point is over 30 days old", async () => {
    const day = 86_400_000;
    const pt = (ms: number) => [{ timestamp: new Date(Date.now() - ms).toISOString(), latitude: 1, longitude: 1, accuracy: null, altitude: null }];
    store.set("trail:v1:recent", JSON.stringify(pt(2 * day)));
    store.set("trail:v1:ancient", JSON.stringify(pt(31 * day)));
    invoke.mockResolvedValue({ data: null, error: new Error("offline") });
    mount("cur");
    await settle();
    expect(stored("recent")).toHaveLength(1);
    expect(stored("ancient")).toBeNull();
  });
});
