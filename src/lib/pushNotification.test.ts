import { describe, expect, it, vi } from "vitest";
import { deliverAlerts, validateAlerts, type PushAlert } from "../../supabase/functions/_shared/push_message";
const alert: PushAlert = { alert_id: 1, user_id: "u-1", venue_id: "V", kind: "closed", title: "Closed", body: "Closed today", for_date: "2026-12-17" };
describe("316 push delivery", () => {
  it("rejects invalid arrays and missing fields before sending", () => {
    expect(validateAlerts({ alerts: "bad" })).toBeNull();
    for (const key of Object.keys(alert)) { const a = { ...alert }; delete a[key]; expect(validateAlerts({ alerts: [a] })).toBeNull(); }
  });
  it("takes the first of repeated ids and caps at 500", () => {
    expect(validateAlerts({ alerts: [alert, { ...alert, alert_id: "1", title: "second" }] })).toEqual([alert]);
    expect(validateAlerts({ alerts: Array.from({ length: 501 }, (_, n) => ({ ...alert, alert_id: n })) })).toHaveLength(500);
  });
  it("returns zeros with no devices", async () => {
    const send = vi.fn();
    expect(await deliverAlerts([alert], [], { send, remove: vi.fn(), log: vi.fn() })).toEqual([{ alert_id: 1, sent: 0, failed: 0, unregistered: 0 }]);
    expect(send).not.toHaveBeenCalled();
  });
  it("counts success, failure and invalid devices separately, without retries", async () => {
    const send = vi.fn().mockResolvedValueOnce({ status: 200, unregistered: false }).mockResolvedValueOnce({ status: 404, unregistered: false }).mockResolvedValueOnce({ status: 400, unregistered: true }).mockResolvedValueOnce({ status: 500, unregistered: false });
    const remove = vi.fn();
    const result = await deliverAlerts([alert], ["ok", "gone", "unregistered", "failed"].map(token => ({ user_id: alert.user_id, token })), { send, remove, log: vi.fn() });
    expect(result).toEqual([{ alert_id: 1, sent: 1, failed: 1, unregistered: 2 }]);
    expect(remove.mock.calls).toEqual([["gone"], ["unregistered"]]); expect(send).toHaveBeenCalledTimes(4);
  });
  it("does not resend a stale token in the same batch", async () => {
    const send = vi.fn().mockResolvedValue({ status: 404, unregistered: false });
    const remove = vi.fn();
    const results = await deliverAlerts([alert, { ...alert, alert_id: 2 }], [{ user_id: "u-1", token: "gone" }], { send, remove, log: vi.fn() });
    expect(results[1].unregistered).toBe(1); expect(send).toHaveBeenCalledOnce(); expect(remove).toHaveBeenCalledOnce();
  });
});
