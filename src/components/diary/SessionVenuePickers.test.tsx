// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import DiaryNew from "@/pages/DiaryNew";
import VenuePickerOverlay from "./VenuePickerOverlay";

const mocks = vi.hoisted(() => {
  const base = { parent_id: null, latitude: 52, longitude: -3, contact_email: "set", water_types: { water_type: "River" } };
  return {
    rows: [
      { ...base, venue_id: "R", name: "Upper Wye", level: "river" },
      { ...base, venue_id: "E", name: "Empty River", level: "river" },
      { ...base, venue_id: "L", name: "Lake", level: "water", water_types: { water_type: "Stillwater" } },
      { ...base, venue_id: "N", name: "Near", level: "beat", parent_id: "R" },
      { ...base, venue_id: "F", name: "Far", level: "beat", parent_id: "R", latitude: 52.1 },
    ],
    updates: vi.fn(), inserts: vi.fn(), createSession: vi.fn(),
  };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "test-user" } }) }));
vi.mock("@/contexts/ActiveSessionContext", () => ({ useActiveSession: () => ({ refresh: vi.fn() }) }));
vi.mock("@/services/eventLogger", () => ({ logEvent: vi.fn() }));
vi.mock("@/lib/testFixtures", () => ({ isTestSessionFor: async () => true }));
vi.mock("@/services/diaryService", () => ({ createSession: mocks.createSession, endSession: vi.fn() }));
vi.mock("@/services/rodTree", () => ({ saveToTree: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/diary/DiaryAutocomplete", () => ({ default: ({ options, onChange, value }: any) => <div>
  <output aria-label="Chosen venue">{value}</output>
  {options.map((option: any) => <button key={option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
</div> }));
vi.mock("@/components/diary/setup/SetupWizard", () => ({ default: ({ venueName, onComplete }: any) => <div>
  <p>Rig for {venueName}</p>
  <button onClick={() => onComplete({ rod: { flies: {}, flyCount: 1 } })}>Complete setup</button>
</div> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => {
    const filters: Record<string, unknown> = {};
    let offset = 0;
    const result = () => ({ data: table === "venues_new"
      ? mocks.rows.filter(row => Object.entries(filters).every(([key, value]) => key === "is_active" || key === "is_searchable" || (row as any)[key] === value)).slice(offset, offset + 1000)
      : [], error: null });
    const query: any = {
      select: () => query, order: () => query, limit: () => query,
      eq: (key: string, value: unknown) => { filters[key] = value; return query; },
      ilike: (key: string, value: unknown) => { filters[key] = value; return query; },
      range: (start: number) => { offset = start; return query; },
      update: (payload: unknown) => { mocks.updates(table, payload); return query; },
      insert: (payload: unknown) => { mocks.inserts(table, payload); return query; },
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      single: async () => ({ data: { id: "rod" }, error: null }),
      then: (resolve: any) => Promise.resolve(result()).then(resolve),
    };
    return query;
  }, functions: { invoke: vi.fn() },
} }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.createSession.mockResolvedValue({ id: "new-session" });
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
});

function mount(kind: "start" | "switch", gps = false) {
  const switched = vi.fn();
  const now = Date.now();
  if (gps) Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
    getCurrentPosition: (success: (position: unknown) => void) => success({
      coords: { latitude: 52.001, longitude: -3, accuracy: 20 }, timestamp: now,
    }),
  } });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {kind === "start" ? <DiaryNew /> : <VenuePickerOverlay sessionId="session" currentVenueName="Other"
      activeRodIndex={0} lastFix={() => gps ? { latitude: 52.001, longitude: -3, accuracy: 20, timestamp: new Date(now).toISOString() } : null}
      onClose={vi.fn()} onSwitched={switched} />}
  </QueryClientProvider></MemoryRouter>);
  return switched;
}

async function assertSelection(kind: "start" | "switch", name: string, id: string, switched: ReturnType<typeof vi.fn>) {
  if (kind === "start") {
    await waitFor(() => expect(screen.getByLabelText("Chosen venue").textContent).toBe(name));
    fireEvent.click(screen.getByRole("button", { name: /Build your rig/ }));
    expect(screen.getByText(`Rig for ${name}`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Complete setup" }));
    await waitFor(() => expect(mocks.createSession).toHaveBeenCalledWith(expect.objectContaining({ venue_name: name, venue_id: id })));
  } else {
    await waitFor(() => expect(switched).toHaveBeenCalledWith(name, name === "Lake" ? "stillwater" : "river"));
    expect(mocks.updates).toHaveBeenCalledWith("fishing_sessions", expect.objectContaining({ venue_name: name, venue_id: id }));
  }
}

describe.each(["start", "switch"] as const)("335 %s picker", kind => {
  it.each(["whole", "beat"])("defers selection until %s is chosen, then records its name and id", async selection => {
    const switched = mount(kind);
    fireEvent.click(await screen.findByRole("button", { name: kind === "start" ? "Upper Wye" : "Upper Wye river" }));
    await screen.findByRole("heading", { name: "Which beat on the Upper Wye?" });
    expect(mocks.updates).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
    if (kind === "start") expect(screen.getByRole("button", { name: /Build your rig/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: /You're near/ })).toBeNull();
    const beats = screen.getAllByRole("button").filter(button => ["Far", "Near"].includes(button.textContent ?? ""));
    expect(beats.map(button => button.textContent)).toEqual(["Far", "Near"]);
    fireEvent.click(screen.getByRole("button", { name: selection === "whole" ? "I don't know: the whole Upper Wye" : "Near" }));
    await assertSelection(kind, selection === "whole" ? "Upper Wye" : "Near", selection === "whole" ? "R" : "N", switched);
  });

  it.each(["Lake", "Empty River"])("selects %s without a beat step", async name => {
    const switched = mount(kind);
    fireEvent.click(await screen.findByRole("button", { name: kind === "start" ? name : `${name} ${name === "Lake" ? "stillwater" : "river"}` }));
    await assertSelection(kind, name, name === "Lake" ? "L" : "E", switched);
    expect(screen.queryByRole("heading", { name: /Which beat/ })).toBeNull();
  });

  it("goes back without choosing", async () => {
    mount(kind);
    fireEvent.click(await screen.findByRole("button", { name: kind === "start" ? "Upper Wye" : "Upper Wye river" }));
    await screen.findByRole("heading", { name: "Which beat on the Upper Wye?" });
    fireEvent.click(screen.getByRole("button", { name: "Back to the list" }));
    expect(screen.getByRole("button", { name: kind === "start" ? "Upper Wye" : "Upper Wye river" })).toBeTruthy();
    expect(mocks.updates).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("offers a nearby suggestion only with fresh accurate GPS", async () => {
    const switched = mount(kind, true);
    fireEvent.click(await screen.findByRole("button", { name: kind === "start" ? "Upper Wye" : "Upper Wye river" }));
    const suggested = await screen.findByRole("button", { name: "You're near Near. Use this beat" });
    expect(screen.getByRole("button", { name: "Near · 0.1 km" })).toBeTruthy();
    fireEvent.click(suggested);
    await assertSelection(kind, "Near", "N", switched);
  });

  it("keeps Home first and clears the venue id when switching Home", async () => {
    const switched = mount(kind);
    const home = await screen.findByRole("button", { name: kind === "start" ? "Home (practice / no real venue)" : "Home —" });
    const venueButtons = screen.getAllByRole("button").filter(button => button === home || button.textContent === "Upper Wye");
    expect(venueButtons[0]).toBe(home);
    fireEvent.click(home);
    if (kind === "switch") {
      await waitFor(() => expect(switched).toHaveBeenCalledWith("Home", null));
      expect(mocks.updates).toHaveBeenCalledWith("fishing_sessions", { venue_name: "Home", venue_id: null });
    } else {
      expect(screen.getByLabelText("Chosen venue").textContent).toBe("Home");
      expect(screen.getByRole("button", { name: /Build your rig/ }).hasAttribute("disabled")).toBe(true);
    }
  });
});