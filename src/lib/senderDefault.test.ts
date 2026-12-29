import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("323: the default sender uses .fish, retaining the MAIL_FROM override", () => {
  const source = readFileSync("supabase/functions/_shared/site.ts", "utf8");
  expect(source).toContain('Deno.env.get("MAIL_FROM") ?? "It\'s Catching <hello@itscatching.fish>"');
  expect(source).toContain("itscatching.fish>");
  expect(source).not.toContain("itscatching.uk>");
});