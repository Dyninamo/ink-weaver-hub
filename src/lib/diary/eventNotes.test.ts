import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { readEventNotes, keptFromNotes, writeEventNotes } from "./eventNotes";
describe("phone event notes", () => {
  it("reads plain words", () => { expect(readEventNotes("good fish")).toEqual({text: "good fish", extras: null}); expect(keptFromNotes("good fish")).toBeNull(); });
  it("reads phone kept outcome and words", () => { const raw = '{"text":"good fish","kept_released":"kept","input_method":"voice"}'; expect(readEventNotes(raw).text).toBe("good fish"); expect(keptFromNotes(raw)).toBe("kept"); });
  it("keeps words appended after JSON", () => expect(readEventNotes('{"kept_released":"kept"} and a typo').text).toBe("and a typo"));
  it("leaves malformed JSON as words", () => expect(readEventNotes("{not json").text).toBe("{not json"));
  it("preserves other phone keys on outcome edit", () => expect(JSON.parse(writeEventNotes({kept_released:"kept", input_method:"voice"}, "new words", "released")!)).toEqual({input_method:"voice", kept_released:"released", text:"new words"}));
  it("does not invent JSON without metadata", () => expect(writeEventNotes(null,"  ","kept")).toBeNull());
  it("matches the deployed reader byte for byte", () => expect(readFileSync("supabase/functions/_shared/event_notes.ts","utf8")).toBe(readFileSync("src/lib/diary/eventNotes.ts","utf8")));
});
