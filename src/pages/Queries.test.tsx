// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/hooks/useGhillieConsent", () => ({ useGhillieConsent: () => ({ agreed: true, ready: true }) }));
vi.mock("@/components/advice/GhillieConsentDialog", () => ({ default: () => null }));
vi.mock("@/components/VenueForecast", () => ({ default: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "test" }, profile: { home_venue_id: "A" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  from: (table: string) => ({ select: () => table === "venues_new"
    ? { eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: [{ venue_id: "A", name: "Test water" }] }) }) }) }
    : { order: () => ({ limit: () => Promise.resolve({ data: [] }) }) } }),
} }));
import Queries from "./Queries";
import { getAccess } from "@/lib/ghillieAccess";
beforeEach(() => { vi.stubGlobal("React", React); localStorage.clear(); mocks.invoke.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it.each([false, true])("the advice screen repeats the same question and date (storage blocked: %s)", async (blocked) => {
  if (blocked) vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  let asks = 0;
  mocks.invoke.mockImplementation(async (name: string) => ({ data: name === "get-venue-advice"
    ? { venue: { venue_id: "A", name: "Test water" }, date: "2026-12-30", season_status: { open: true } }
    : ++asks === 1 ? { narrative: "Boat or bank?", needs_access: true, chips: [{ label: "Must be hidden", category: "spot" }] }
    : { narrative: "Bank answer", needs_access: false, chips: [] } }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/queries?q=Where%20should%20I%20fish%20tomorrow%3F"]}><Queries /></MemoryRouter></QueryClientProvider>);
  await screen.findByText("Boat or bank?");
  expect(screen.queryByText("Must be hidden")).toBeNull();
  const first = mocks.invoke.mock.calls.find(([name]) => name === "ask-ghillie")![1].body;
  fireEvent.click(screen.getByRole("button", { name: "From the bank" }));
  await screen.findByText("Bank answer");
  const calls = mocks.invoke.mock.calls.filter(([name]) => name === "ask-ghillie");
  expect(calls).toHaveLength(2);
  expect(calls[1][1].body).toEqual({ ...first, access: "bank" });
  expect(getAccess("A", first.date)).toBe(blocked ? null : "bank");
  expect(screen.queryByRole("button", { name: "From a boat" })).toBeNull();
  client.clear();
});
