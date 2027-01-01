import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { riverMove } from './river_move.ts';
const { cases } = JSON.parse(await Deno.readTextFile(new URL('./river_move_cases.json', import.meta.url)));
assertEquals(cases.length, 18);
for (const c of cases) Deno.test(`343 river movement: ${c.name}`, () => {
  assertEquals(riverMove(c.days, c.kind, c.p25, c.p75), c.want);
});