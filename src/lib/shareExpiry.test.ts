import { it,expect } from "vitest";
import { linkExpiry } from "../../supabase/functions/create-share-link/expiry";
it("ordinary links expire exactly 30 days later",()=>expect(linkExpiry(false,Date.parse("2026-12-29T12:00:00Z"))).toBe("2027-01-28T12:00:00.000Z"));
it("kept links have no expiry",()=>expect(linkExpiry(true,Date.parse("2026-12-29"))).toBeNull());
