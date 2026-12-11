// 312
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolveAdviceVenue, venueInQuestion, type AdviceVenue } from "./adviceVenue";
import { parseAdviceDate } from "./shared/advice_date";
import { dateNoteFor, inAdviceWindow } from "@/components/advice/adviceText";
import listedNames from "./shared/fixtures/listed_venue_names.json";

// 313: the listed venues' names as read from the venue directory on 2026-12-11.
const venues: AdviceVenue[] = (listedNames as string[]).map((name, i) => ({ venue_id: `V${i}`, name }));
const named = (n: string): AdviceVenue => venues.find((v) => v.name === n)!;
const home = named("Rutland Water");
const picked = named("River Itchen");

describe("which venue a question is about", () => {
  it.each([
    ["what flies for grafham tomorrow", "Grafham Water"],
    ["test at stockbridge", "River Test"],
    ["brown trout on the dee", "Dee"],
    ["chatton lakes", "Chatton Trout Fishery"],
    ["upper irfon next week", "Upper Irfon"],
  ])("reads %j as %s", (question, venue) => {
    expect(resolveAdviceVenue(question, venues, { home })).toEqual({ venue: named(venue), source: "question" });
  });
  it("falls back to the home venue for 'what leader for buzzers?'", () => {
    expect(resolveAdviceVenue("what leader for buzzers?", venues, { home })).toEqual({ venue: home, source: "home" });
  });
  it("uses the picked venue before the home venue, and a named venue before both", () => {
    expect(resolveAdviceVenue("what leader for buzzers?", venues, { picked, home })?.source).toBe("picker");
    expect(resolveAdviceVenue("Grafham Water on Saturday?", venues, { picked, home })?.venue.name).toBe("Grafham Water");
    expect(resolveAdviceVenue("what leader for buzzers?", venues, {})).toBeNull();
  });
  it("matches against the list it is given, and a new list replaces the old one", () => {
    const few: AdviceVenue[] = [{ venue_id: "A", name: "Rutland Water" }];
    expect(venueInQuestion("grafham tomorrow", few)).toBeNull();
    expect(venueInQuestion("rutland tomorrow", few)?.venue_id).toBe("A");
    expect(venueInQuestion("grafham tomorrow", venues)?.name).toBe("Grafham Water");
    expect(venueInQuestion("grafham tomorrow", [])).toBeNull();
  });
});

describe("the phone's matcher files", () => {
  it.each([
    ["venueQueryCore.ts", "64fab159848349d284508a584885d9a9d07088ef275b21265417077e186509ba"],
    ["queryStopwords.ts", "98e28ce578dc75acc588d2ec71e3b74bd2e8c461c54eafa24fa85b5f4b6ff2cd"],
  ])("%s is the attached file, byte for byte", (file, sha) => {
    expect(createHash("sha256").update(readFileSync(`src/lib/shared/${file}`)).digest("hex")).toBe(sha);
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
