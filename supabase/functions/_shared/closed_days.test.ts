import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { dayStatus } from "./plan_venue.ts";
const read = async (name: string) => JSON.parse(await Deno.readTextFile(new URL(name, import.meta.url)));
const cases = (await read("./closed_day_cases.json")).cases;
for (const c of cases) {
  Deno.test(c.name, () => assertEquals(dayStatus(c.closed_days, c.date), c.expect));
}
