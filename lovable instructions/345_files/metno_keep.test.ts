import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { dailyFromMet } from "./metno.ts";
import { keepPastHours } from "./metno_keep.ts";

// deno-lint-ignore no-explicit-any
const answer = (fromHour: number, toHour: number, mm: number): any => ({
  geometry: { coordinates: [-3.4, 55.1, 50] },
  properties: {
    timeseries: Array.from({ length: toHour - fromHour }, (_, i) => ({
      time: new Date(Date.UTC(2027, 0, 1, fromHour + i)).toISOString().replace(".000", ""),
      data: { instant: { details: { wind_speed: 5, air_temperature: 6 } }, next_1_hours: { details: { precipitation_amount: mm } } },
    })),
  },
});
const noon = Date.UTC(2027, 0, 1, 12, 5);
// deno-lint-ignore no-explicit-any
const rain = (raw: any, day: string) => dailyFromMet(raw).find((d) => d.date === day)?.precip_mm;

Deno.test("the wet morning stays in today's total", () => {
  const kept = keepPastHours(answer(0, 48, 2), answer(12, 60, 0), noon);
  assertEquals(rain(kept, "2027-01-01"), 24);
  assertEquals(kept.properties.timeseries.length, 60);
});
Deno.test("kept again and again, no hour is counted twice and only today is kept", () => {
  let body = answer(0, 48, 1);
  for (let h = 1; h <= 24 * 10; h++) body = keepPastHours(body, answer(h, h + 48, 1), Date.UTC(2027, 0, 1, h, 5));
  const days = dailyFromMet(body);
  assertEquals(days[0].date, "2027-01-11");   // the last answer is from midnight on the 11th
  assertEquals(days.slice(0, 2).every((d) => d.precip_mm === 24), true);
  assertEquals(body.properties.timeseries.length <= 24 + 48, true);
});
Deno.test("nothing stored, or an unreadable one: the new answer as it is", () => {
  const fresh = answer(12, 60, 0);
  assertEquals(keepPastHours(null, fresh, noon), fresh);
  assertEquals(keepPastHours({ properties: {} }, fresh, noon), fresh);
});
