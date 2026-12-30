import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { dayState } from './day_state.ts';
import { ADVICE_BANDS } from './advice_bands.ts';
const { cases } = JSON.parse(await Deno.readTextFile(new URL('./day_state_cases.json', import.meta.url)));
assertEquals(cases.length, 153);
for (const [i, c] of cases.entries()) {
  Deno.test(`333 day state ${i + 1}: ${c.scenario} type ${c.facts.water_type_id}`, () => {
    assertEquals(dayState(c.raw, c.facts, ADVICE_BANDS), c.expect);
  });
}