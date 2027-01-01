import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { adviceBandOf } from './bands.ts';

// Exercise the deployed function without starting its server or calling any service.
const source = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
const band = source.slice(source.indexOf('function bandOf('), source.indexOf('const BAND_TEXT'));
const advice = source.slice(source.indexOf('function adviceFor('), source.indexOf('// ---------- Handler'));
// The isolated function uses the same band conversion as the deployed handler.
// Supply it through the module's lexical scope, not a replacement implementation.
const executable = await import(`data:application/typescript,${encodeURIComponent(
  `const adviceBandOf = ${adviceBandOf.toString()};\n` + band + advice + '\nexport { adviceFor };'
)}`);

Deno.test('343 rising low water: first rise is not reliably productive', () => {
  assertEquals(executable.adviceFor('rising', null, 'low'),
    'A lift on low water. The first of a rise sometimes switches fish on, but not reliably. Go up a hook size and add weight as colour comes in, working the inside of bends and crease lines.');
});
Deno.test('343 falling high water: improving towards normal height', () => {
  assertEquals(executable.adviceFor('falling', null, 'high'),
    'Up and coloured but dropping — a river fining down: improving, but not at its best until it nears its normal height. Start with larger/darker patterns and stouter tippet in the edges, tails and slacker water, and scale down as it clears.');
});
Deno.test('343 falling normal water: fishable and improving', () => {
  assertEquals(executable.adviceFor('falling', null, 'normal'),
    'Dropping back and clearing from a modest rise — fishable, and improving as it nears its normal height. Standard tactics, scaling fly size and tippet down as the colour goes.');
});