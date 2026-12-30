// 341: master's cases for the flies dressed for the day.
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { dressFlies } from './fly_dress.ts';
import { FLY_RULES } from './fly_rules_data.ts';
const { doc, flies, cases } = JSON.parse(await Deno.readTextFile(new URL('./fly_dress_cases.json', import.meta.url)));
Deno.test('341 fly dressing: all 119 master cases, from the case data and the deployed data', () => {
  assertEquals(cases.length, 119);
  for (const c of cases) {
    assertEquals(dressFlies(flies, c.state, doc), c.expect, c.scenario);
    assertEquals(dressFlies(flies, c.state, FLY_RULES), c.expect, c.scenario);
  }
});
