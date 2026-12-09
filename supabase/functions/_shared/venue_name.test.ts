// Prompt 296 — the shared normaliser test. Run: deno test --allow-read supabase/functions/_shared/venue_name.test.ts
// The cases file is master's and is never edited here.
import { normalise } from "./venue_name.ts";

Deno.test("normalise matches every case from master", async () => {
  const file = JSON.parse(await Deno.readTextFile(new URL("./venue_name_normalise_cases.json", import.meta.url)));
  const cases = file.cases as Array<{ in: string; strip_area: boolean; out: string }>;
  const bad: string[] = [];
  let passed = 0;
  for (const c of cases) {
    const got = normalise(c.in, { stripArea: c.strip_area });
    if (got === c.out) passed++;
    else if (bad.length < 5) bad.push(`${JSON.stringify(c.in)} strip_area=${c.strip_area}: expected ${JSON.stringify(c.out)}, got ${JSON.stringify(got)}`);
  }
  console.log(`venue_name normalise: ${passed} / ${cases.length}`);
  if (passed !== cases.length) throw new Error(`${cases.length - passed} mismatches, first:\n${bad.join("\n")}`);
  if (cases.length !== 3852) throw new Error(`expected 3852 cases, file has ${cases.length}`);
});
