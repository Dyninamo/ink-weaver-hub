// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/hooks/useGhillieConsent", () => ({ useGhillieConsent: () => ({ agreed: true }) }));
vi.mock("@/components/advice/GhillieConsentDialog", () => ({ default: () => null }));
vi.mock("@/services/eventLogger", () => ({ logEvent: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  functions: { invoke: mocks.invoke }, from: () => ({ select: () => Promise.resolve({ data: [] }) }),
} }));
import AskGhillieOverlay from "./AskGhillieOverlay";
import { getAccess } from "@/lib/ghillieAccess";
beforeEach(() => { vi.stubGlobal("React", React); localStorage.clear(); mocks.invoke.mockReset(); });
afterEach(cleanup);
it.each([ ["From a boat", "boat"], ["From the bank", "bank"] ])("replays the exact question with %s and remembers it", async (label, choice) => {
  mocks.invoke.mockResolvedValueOnce({ data: { narrative: "Boat or bank?", needs_access: true, chips: [{ category: "spot", label: "Must be hidden" }] } })
    .mockResolvedValue({ data: { narrative: "Answer for your choice.", needs_access: false, chips: [] } });
  render(<AskGhillieOverlay session={{ id: "S", venue_id: "A", venue_name: "Test water" } as any} events={[]} currentSetup={{} as any} latestWeather={null} onClose={() => {}} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Where should I fish?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask the ghillie" }));
  await screen.findByText("Boat or bank?");
  expect(screen.queryByText("Must be hidden")).toBeNull();
  const first = mocks.invoke.mock.calls[0][1].body;
  expect(first.access).toBeUndefined();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: label }));
  await screen.findByText("Answer for your choice.");
  const second = mocks.invoke.mock.calls[1][1].body;
  expect(second.question).toBe(first.question);
  expect(second.date).toBe(first.date);
  expect(second.access).toBe(choice);
  expect(getAccess("A", first.date)).toBe(choice);
  expect(screen.queryByRole("button", { name: label })).toBeNull();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "What line should I use?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask the ghillie" }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(3));
  expect(mocks.invoke.mock.calls[2][1].body.access).toBe(choice);
});
