import { describe, expect, it, vi } from "vitest";
import { incidentEmail, runIncident, validateIncident, type IncidentReport } from "../../supabase/functions/report-incident/logic";
const report: IncidentReport = { id: "11111111-1111-4111-8111-111111111111", created_at: "2026-12-17T14:05:00Z", kind: "pollution", note: "Foam at the bridge", latitude: 52, longitude: -2, accuracy_m: 4.6, venue_id: "V-1", photo_count: 1 };
describe("316 incident report", () => {
  it("accepts the phone body", () => expect(validateIncident(report)).toBeNull());
  it("rejects invalid kind", () => expect(validateIncident({ ...report, kind: "spam" })).toBe("invalid kind"));
  it("rejects a 1001-character note", () => expect(validateIncident({ ...report, note: "x".repeat(1001) })).not.toBeNull());
  it("rejects 4 photos", () => expect(validateIncident({ ...report, photo_count: 4 })).not.toBeNull());
  it.each([{ latitude: 91 }, { longitude: -181 }, { accuracy_m: NaN }, { id: "not-uuid" }, { created_at: "invalid" }, { venue_id: "x".repeat(65) }])("rejects bad input %j", invalid => expect(validateIncident({ ...report, ...invalid })).not.toBeNull());
  it("formats a water report exactly", () => {
    expect(incidentEmail(report, "River Test", ["https://example.com/1.jpg"])).toEqual({
      subject: "Incident report: Pollution (discoloured water, smell, foam, sewage) at River Test",
      text: "An angler using It's Catching reports: Pollution (discoloured water, smell, foam, sewage)\nWhen: 17 December 2026, 14:05\nWater: River Test\nPosition: 52, -2 (within 5 m) https://www.google.com/maps?q=52,-2\nNote: Foam at the bridge\nPhotos (links work for 7 days):\nhttps://example.com/1.jpg\n\nSent for the angler by It's Catching. This does not replace a call to the Environment Agency incident hotline (0800 80 70 60) or Natural Resources Wales (0300 065 3000).",
    });
  });
  it("formats an unnamed report without position", () => {
    const email = incidentEmail({ ...report, kind: "fish_kill", latitude: null, longitude: null, note: null }, null, []);
    expect(email.subject).toBe("Incident report: Dead or gasping fish");
    expect(email.text).toContain("Water: not named\nPosition: not given\nNote: none\nPhotos (links work for 7 days):\nnone");
  });
  it("omits unknown accuracy and uses London summer time", () => {
    const email = incidentEmail({ ...report, created_at: "2026-07-17T14:05:00Z", accuracy_m: null }, null, []);
    expect(email.text).toContain("When: 17 July 2026, 15:05");
    expect(email.text).toContain("Position: 52, -2 https://");
  });
  it("does not forward an already-forwarded row", async () => {
    const forward = vi.fn(), stamp = vi.fn();
    const result = await runIncident(report, { claim: async () => ({ status: 200, report: { ...report, forwarded_at: "done", forwarded_to: ["recipient"] } }), forward, stamp });
    expect(result).toEqual({ status: 200, body: { forwarded_to: ["recipient"] } });
    expect(forward).not.toHaveBeenCalled(); expect(stamp).not.toHaveBeenCalled();
  });
  it.each([[409, "id in use"], [429, "daily limit reached"]])("does not send after claim status %s", async (status, error) => {
    const forward = vi.fn();
    expect(await runIncident(report, { claim: async () => ({ status, error }), forward, stamp: vi.fn() })).toEqual({ status, body: { error } });
    expect(forward).not.toHaveBeenCalled();
  });
  it("a failed send does not stamp forwarding; retry uses the stored report", async () => {
    const stored = { ...report, note: "original" };
    const stamp = vi.fn(), forward = vi.fn().mockResolvedValueOnce({ status: 502, error: "forward failed" }).mockResolvedValueOnce({ status: 200, recipient: "recipient" });
    const deps = { claim: async () => ({ status: 200, report: stored }), forward, stamp };
    expect((await runIncident(report, deps)).status).toBe(502); expect(stamp).not.toHaveBeenCalled();
    expect(await runIncident({ ...report, note: "changed on retry" }, deps)).toEqual({ status: 200, body: { forwarded_to: ["recipient"] } });
    expect(forward).toHaveBeenLastCalledWith(stored); expect(stamp).toHaveBeenCalledOnce();
  });
});
