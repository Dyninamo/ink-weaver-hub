// Prompt 311 — fly_lists.ts (master's file, never edited here). The second case is the one in
// FishingDiary/__tests__/flyLists.test.ts on master.
// Run: deno test supabase/functions/_shared/fly_lists.test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { catalogueIndex, filterVenueFlies, rankedCatalogueFlies } from "./fly_lists.ts";

Deno.test("rankedCatalogueFlies drops a row whose ban class the fishery bans", () => {
  const rows = [
    { pattern_name: "Booby", rank: 1, ban_classes: '["buoyant_lure","nymph"]' },
    { pattern_name: "Diawl Bach", rank: 2, ban_classes: null },
    { pattern_name: "Buzzer", rank: 3, ban_classes: "[]" },
  ];
  assertEquals(rankedCatalogueFlies(rows, ["buoyant_lure"]), ["Diawl Bach", "Buzzer"]);
  // unknown rules strike nothing, and the order is the rank's
  assertEquals(rankedCatalogueFlies([...rows].reverse(), null), ["Booby", "Diawl Bach", "Buzzer"]);
});

Deno.test("filterVenueFlies: month grade, bans and one spelling per fly", () => {
  const flies = ["Mayfly", "Booby", "alex", "Damsel Nymphs", "Damsel Nymph", "Mini Snake", "Local Special"].map((n) => ({ n }));
  const rows = ["Diawl Bach", "Booby", "Snake", "Alexandra", "Damsel Nymph"].map((pattern_name, i) => ({ pattern_name, rank: i + 1 }));
  const catalogue = catalogueIndex([
    { name: "Diawl Bach" }, { name: "Booby" }, { name: "Snake" }, { name: "Alexandra", aliases: ["alex"] },
    { name: "Damsel Nymph" }, { name: "Mayfly" },
  ]);
  const out = filterVenueFlies(flies, rows, catalogue, ["buoyant_lure", "tandem_lure"]);
  assertEquals(out.map((f) => f.n), ["alex", "Damsel Nymphs", "Local Special"]);
});
