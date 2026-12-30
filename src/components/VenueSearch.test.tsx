// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import VenueSearch from "./VenueSearch";

const { river, children } = vi.hoisted(() => {
  const base = { full_name: "", water_type_id: 3, region_id: 0, county: null, river_name: null, latitude: 52, longitude: -3, session_count: 0, display_context: null, search_text: "wye" };
  return {
    river: { ...base, venue_id: "R", name: "Upper Wye", level: "river", parent_id: null },
    children: [
      { ...base, venue_id: "N", name: "Near", level: "beat", parent_id: "R" },
      { ...base, venue_id: "F", name: "Far", level: "beat", parent_id: "R", latitude: 52.1 },
      { ...base, venue_id: "S", name: "Section", level: "section", parent_id: "R" },
      { ...base, venue_id: "B", name: "Nested beat", level: "beat", parent_id: "S" },
    ],
  };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  let parent: string | undefined;
  let section = false;
  const query = {
    select: () => query, order: () => query, limit: () => query,
    ilike: () => query,
    eq: (key: string, value: string) => { if (key === "parent_id") parent = value; return query; },
    in: (key: string) => { if (key === "parent_id") section = true; return query; },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: table === "water_types" ? [] : section ? children.filter(c => c.parent_id === "S") : parent ? children.filter(c => c.parent_id === parent) : [river], error: null }).then(resolve),
  };
  return query;
} } }));
afterEach(cleanup);

describe("334 search selection", () => {
  it.each([false, true])("selects the river or suggested beat, preserving nested sections (GPS %s)", async gps => {
    const request = vi.fn();
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (success: (p: unknown) => void) => success({ coords: { latitude: 52.001, longitude: -3, accuracy: 20 } }) } });
    render(<VenueSearch onAdviceRequest={request} />);
    if (gps) fireEvent.click(screen.getByRole("button", { name: "Near me" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search venues" }), { target: { value: "wye" } });
    fireEvent.click(await screen.findByRole("option", { name: /Upper Wye/ }));
    const whole = await screen.findByRole("button", { name: "I don't know: the whole Upper Wye" });
    expect(screen.getByRole("option", { name: /Nested beat/ })).toBeTruthy();
    if (gps) {
      expect(screen.getByRole("option", { name: /Near · 0.1 km/ })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "You're near Near. Use this beat" }));
    } else {
      expect(screen.queryByRole("button", { name: /You're near/ })).toBeNull();
      const options = screen.getAllByRole("option").map(el => el.textContent);
      expect(options.findIndex(n => n?.includes("Far"))).toBeLessThan(options.findIndex(n => n?.includes("Near")));
      fireEvent.click(whole);
    }
    fireEvent.click(await screen.findByRole("button", { name: "Get Advice" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith(gps ? "N" : "R", gps ? "Near" : "Upper Wye", expect.any(String), undefined));
  });
});