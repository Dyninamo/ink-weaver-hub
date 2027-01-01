import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { summariseSeries } from '../_shared/river_series.ts';
import { riverMove } from '../_shared/river_move.ts';
import { gaugeBand, adviceBandOf, GAUGE_BAND_TEXT } from './bands.ts';
const source = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
const prefix = source.slice(0, source.indexOf('// ---------- Handler ----------'))
  .replace(/import\s[\s\S]*?;\n/g, '')
  .replace('const USER_AGENT = RIVER_USER_AGENT;', 'const USER_AGENT = "unit-test";');
const inference = source.slice(source.indexOf('    // 343: percentiles'), source.indexOf('    return new Response(\n      JSON.stringify({ river_conditions: { ...out'));
async function load(on = true) {
  const prelude = `const summariseSeries = ${summariseSeries.toString()};
    import { riverMove } from '${new URL('../_shared/river_move.ts', import.meta.url)}';
    import { gaugeBand, adviceBandOf, GAUGE_BAND_TEXT } from '${new URL('./bands.ts', import.meta.url)}';`;
  return await import(`data:application/typescript,${encodeURIComponent(prelude + prefix.replace('const RIVER_MOVE_V13 = true;', `const RIVER_MOVE_V13 = ${on};`) +
    '\nexport { fetchEASeries, fetchFloodMonSeries, fetchNRWSeries, daysAgo };\n' +
    'export function infer(chosen, gbRow, precip, date, chalk=false) { const gauge = gaugeBand(gbRow, chosen.level?.latest_value, chosen.flow?.latest_value, chalk); ' + inference + '\nreturn out; }')}`);
}
const mod = await load();
const readings = [{ dateTime: '2027-01-01T02:00:00Z', value: 0.6 }, { dateTime: '2027-01-01T05:00:00Z', value: 0.8 }, { dateTime: '2027-01-01T08:00:00Z', value: 1.1 }];
Deno.test('343 all three feeds use the latest reading; NRW requests tomorrow', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('graph/getdata')) {
      assertEquals(new URL(url).searchParams.get('to'), mod.daysAgo(-1));
      return Response.json(readings);
    }
    if (url.endsWith('measures.json')) return Response.json({ items: [{ '@id': 'https://example.test/level-i-900-m', parameter: 'level', period: 900 }] });
    return Response.json({ items: readings.map(r => ({ ...r, measure: 'river-level-stage-i-m' })) });
  };
  try {
    for (const result of [await mod.fetchEASeries('test'), await mod.fetchFloodMonSeries('test'), await mod.fetchNRWSeries({ level: 1 })]) {
      assertEquals(result.level.latest_value, 1.1);
      assertEquals(result.level.latest_time, '2027-01-01T08:00');
      assertEquals(result.level.blocks, summariseSeries(readings)!.blocks);
    }
  } finally { globalThis.fetch = original; }
});
Deno.test('343 percentile-matched driver, other-series defaults and rollback', async () => {
  const level = { ...summariseSeries(readings)!, delta_7d: -0.1 };
  const flow = { ...summariseSeries([{dateTime:'2026-12-25',value:10},{dateTime:'2027-01-01',value:10}])!, delta_7d: 2 };
  const chosen = { level, flow, reg:{station_id:'test',source:'EA'}, dist:0 };
  const gb = {parameter:'level_m',p25:0.5,p75:0.9,p90:1.2,p97:1.5};
  const precip = {forecast_rain_mm_ahead:0,recent_rain_mm_7d:0,days_since_rain:0};
  const out = mod.infer(chosen,gb,precip,mod.daysAgo(0));
  assertEquals(out.projected_trend,'rising');
  assertEquals([out.stage,out.days_since_peak],['rising',0]);
  assertEquals(out.flow.trend,riverMove(flow.blocks,'flow',null,null).trend);
  assertEquals(out.level.latest_time,'2027-01-01T08:00');
  assertEquals(out.level.delta_7d,-0.1);
  const off = await load(false);
  const legacy = off.infer(chosen,gb,precip,mod.daysAgo(0));
  assertEquals(legacy.projected_trend,'rising'); // flow-first, +2 / 10
  assertEquals(legacy.level.trend,'falling');
  const noBands = mod.infer(chosen,null,precip,mod.daysAgo(0));
  assertEquals(noBands.projected_trend,'steady');
});