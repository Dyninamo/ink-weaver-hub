import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/services/eventLogger", () => ({ logEvent: () => {} }));

import { windMph, orderFliesFromVenueFlies } from "./adviceService";

// Prompt 264: the Results weather bar shows wind_mean_ms × 2.23694 mph, rounded.
describe("windMph", () => {
  it("converts mean m/s to whole mph", () => {
    expect(windMph(3.3)).toBe(7);
    expect(windMph(5.3)).toBe(12);
    expect(windMph(0)).toBe(0);
  });
  it("gives no figure when the service sent none", () => {
    expect(windMph(null)).toBeNull();
    expect(windMph(undefined)).toBeNull();
  });
});

// Prompt 264: Order Flies takes its list from venue_flies (n → { fly: n }).
describe("orderFliesFromVenueFlies", () => {
  it("maps each venue fly's name", () => {
    expect(orderFliesFromVenueFlies([{ n: "Buzzer" }, { n: "Diawl Bach" }])).toEqual([
      { fly: "Buzzer" },
      { fly: "Diawl Bach" },
    ]);
  });
  it("is empty when the venue has no flies", () => {
    expect(orderFliesFromVenueFlies(undefined)).toEqual([]);
  });
});
