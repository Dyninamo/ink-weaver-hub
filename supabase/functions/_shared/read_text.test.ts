import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildReadText } from "./advice_templates.ts";
const read = async (name: string) => JSON.parse(await Deno.readTextFile(new URL(name, import.meta.url)));
const cases = (await read("./read_text_cases.json")).cases;
for (const c of cases) {
  Deno.test(c.name, () => assertEquals(buildReadText(c.daily, c.month, c.opts), c.expect));
}
