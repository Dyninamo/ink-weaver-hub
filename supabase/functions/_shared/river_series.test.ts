import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { summariseSeries } from './river_series.ts';
import { riverMove } from './river_move.ts';
Deno.test('343 instantaneous morning rise is not hidden by daily averaging', () => {
  const readings = Array.from({ length: 10 }, (_, i) => ({ dateTime: `2026-12-${21+i}T02:00:00Z`, value: 0.6 }));
  readings.push(...[0.6, 0.8, 1.1].map((value, i) => ({ dateTime: `2026-12-31T0${2+i*3}:00:00Z`, value })));
  const s = summariseSeries(readings)!;
  assertEquals(s.latest_value, 1.1);
  assert(s.latest_time.endsWith('T08:00'));
  assertEquals(riverMove(s.blocks, 'level', 0.5, 0.9), { trend: 'rising', stage: 'rising', days_since_peak: 0 });
  assertEquals(summariseSeries([]), null);
});