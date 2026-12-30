// 340: master's cases for the read of the day, and the rule card's order by class.
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { composeRead, selectRules } from './read_lines.ts';
import { READ_LINES } from './read_lines_data.ts';
const { doc, cases } = JSON.parse(await Deno.readTextFile(new URL('./read_lines_cases.json', import.meta.url)));
Deno.test('340 read lines: all 153 master cases, from the case data and the deployed data', () => {
  assertEquals(cases.length, 153);
  for (const c of cases) {
    assertEquals(composeRead(c.state, doc, c.boat), c.expect, c.scenario);
    assertEquals(composeRead(c.state, READ_LINES, c.boat), c.expect, c.scenario);
  }
});
Deno.test('340 rule card: one rule per condition in class order, whatever its effect', () => {
  const rule = (condition_type: string, condition_value: string, catch_modifier = 1) => ({ condition_type, condition_value, catch_modifier });
  const rules = [rule('temperature', 'mild', 3), rule('wind', 'Light', 2), rule('wind', 'light', 9), rule('wind', 'strong', 9), rule('water_temp', 'optimal water')];
  const bands = { temperature: 'mild', wind: 'light', water_temp: 'optimal water', light: null };
  assertEquals(selectRules(rules, bands, READ_LINES, 4), [rules[4], rules[1], rules[0]]);
  assertEquals(selectRules(rules, bands, READ_LINES, 2), [rules[4], rules[1]]);
});
