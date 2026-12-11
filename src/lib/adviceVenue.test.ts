// 312
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { coreName, resolveAdviceVenue, venueInQuestion, type AdviceVenue } from "./adviceVenue";
import { parseAdviceDate } from "./shared/advice_date";
import { dateNoteFor, inAdviceWindow } from "@/components/advice/adviceText";

const venues: AdviceVenue[] = [
  { venue_id: "AW-GRAFHAM", name: "Grafham Water", aliases: {} },
  { venue_id: "AW-RUTLAND", name: "Rutland Water", aliases: [] },
  { venue_id: "R-TEST", name: "River Test" },
  { venue_id: "R-ITCHEN", name: "River Itchen" },
  { venue_id: "HOMEF", name: "Home Fishery" },
  { venue_id: "ITCHEN-ABBAS", name: "River Itchen - Itchen Abbas", aliases: ["abbas beat"] },
];
const home: AdviceVenue = { venue_id: "AW-RUTLAND", name: "Rutland Water" };
const picked: AdviceVenue = { venue_id: "R-TEST", name: "River Test" };

describe("which venue a question is about", () => {
  it("picks Grafham Water from 'what flies for grafham tomorrow'", () => {
    expect(resolveAdviceVenue("what flies for grafham tomorrow", venues, { home })).toEqual({ venue: venues[0], source: "question" });
  });
  it("falls back to the home venue for 'what leader for buzzers?'", () => {
    expect(resolveAdviceVenue("what leader for buzzers?", venues, { home })).toEqual({ venue: home, source: "home" });
  });
  it("uses the picked venue before the home venue, and a named venue before both", () => {
    expect(resolveAdviceVenue("what leader for buzzers?", venues, { picked, home })?.source).toBe("picker");
    expect(resolveAdviceVenue("Grafham Water on Saturday?", venues, { picked, home })?.venue.venue_id).toBe("AW-GRAFHAM");
    expect(resolveAdviceVenue("what leader for buzzers?", venues, {})).toBeNull();
  });
  it("takes an exact name first, else the longest name in the question, and reads aliases", () => {
    expect(venueInQuestion("river itchen", venues)?.venue_id).toBe("R-ITCHEN");
    expect(venueInQuestion("dries on the River Itchen - Itchen Abbas today", venues)?.venue_id).toBe("ITCHEN-ABBAS");
    expect(venueInQuestion("is the abbas beat fishing?", venues)?.venue_id).toBe("ITCHEN-ABBAS");
  });
  it("does not take a common word for a venue", () => {
    expect(coreName("Home Fishery")).toBeNull();
    expect(coreName("River Test")).toBeNull();
    expect(venueInQuestion("best fly for my home water to test this evening?", venues)).toBeNull();
    expect(venueInQuestion("grafhams", venues)).toBeNull();
  });
});

describe("the date line under the card header", () => {
  const today = new Date(2026, 11, 11, 12); // Friday 11 December 2026
  it("says when no date was asked for", () => {
    expect(dateNoteFor(parseAdviceDate("what leader for buzzers?", today))).toBe(
      "No date in your question - showing today (Friday 11 December).",
    );
  });
  it("says which day a dated question shows", () => {
    expect(dateNoteFor(parseAdviceDate("what flies for grafham on sunday", today))).toBe("Showing Sunday 13 December.");
  });
  it("keeps to yesterday through 16 days ahead", () => {
    expect([-2, -1, 0, 16, 17].map(inAdviceWindow)).toEqual([false, true, true, true, false]);
  });
});

describe("advice_date.ts", () => {
  it("is the phone's file, byte for byte", () => {
    const hash = createHash("sha256").update(readFileSync("src/lib/shared/advice_date.ts")).digest("hex");
    expect(hash).toBe("1cfb0098c2529002d0994845640638db3e4633f7df20b4dfd6e75bd0798b68a9");
  });
});
