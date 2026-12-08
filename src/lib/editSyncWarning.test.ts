import { describe, it, expect } from "vitest";
import { needsEditSyncWarning } from "./editSyncWarning";
import { payloadToSend } from "./pendingWriteQueue";

describe("272 edit sync warning", () => {
  it("is shown before a change to a saved session", () => {
    expect(needsEditSyncWarning({ isActive: false, hidden: false, acknowledged: false })).toBe(true);
  });
  it("is never shown during a live session", () => {
    expect(needsEditSyncWarning({ isActive: true, hidden: false, acknowledged: false })).toBe(false);
  });
  it("is not shown again after Don't show again", () => {
    expect(needsEditSyncWarning({ isActive: false, hidden: true, acknowledged: false })).toBe(false);
  });
  it("is not shown again for the same session after OK", () => {
    expect(needsEditSyncWarning({ isActive: false, hidden: false, acknowledged: true })).toBe(false);
  });
});

describe("272 queued event write", () => {
  it("is sent with the time the user made it", () => {
    const sent = payloadToSend({
      payload: { session_id: "s", event_type: "catch" },
      queued_at: "2026-12-08T09:00:05.000Z",
      edited_at: "2026-12-08T09:00:00.000Z",
    });
    expect(sent.edited_at).toBe("2026-12-08T09:00:00.000Z");
    expect(sent.event_type).toBe("catch");
  });
  it("falls back to the queue time for a write queued before 272", () => {
    const sent = payloadToSend({ payload: {}, queued_at: "2026-12-08T09:00:05.000Z" });
    expect(sent.edited_at).toBe("2026-12-08T09:00:05.000Z");
  });
});
