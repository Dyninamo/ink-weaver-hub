import { assertEquals, assertMatch, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isTestLogin, resolveTestInputs, TestInputError, validateTestDate, validateTestWeather, validateTestRiver } from './test_inputs.ts';
import { checkTestInputRows } from '../admin-upsert/test_inputs_guard.ts';
export const weather = { temp_max_c: 14, temp_min_c: 6, wind_mean_ms: 3, wind_max_ms: 5, pressure_hpa: 1015, precip_mm: 2, wind_direction_deg: 180, cloud_cover_pct: 50, past_air_mean_c: 8, precip_series: [1,2] };
const river = { gauge_band: 'normal', trend: 'steady' } as const;
const uid = '1590992b-b73b-409d-9062-88f7748ea7ff';
function stub(test = true, stored: unknown = null, failure = false) {
  const calls: string[] = [];
  return { calls, from(table: string) {
    calls.push(table);
    const q = { select: (_: string) => q, eq: (_: string, __: string) => q, maybeSingle: () => Promise.resolve({ data: table === 'test_fixtures' ? test ? {id:uid} : null : stored, error: failure ? {message:'failure'} : null }) };
    return q;
  } };
}
Deno.test('330 valid weather and river shapes pass with nullable/default river fields', () => {
  assertEquals(validateTestWeather(weather), {ok:true,value:weather});
  assertEquals(validateTestRiver(river), {ok:true,value:{...river,recent_rain_mm_7d:null,days_since_rain:null,forecast_rain_mm_ahead:null,horizon_days:1}});
});
for (const [name, bad, reason] of [
  ['missing pressure', {...weather,pressure_hpa:undefined}, /pressure_hpa/],
  ['min exceeds max', {...weather,temp_min_c:20}, /temp_min_c/],
  ['wind outside range', {...weather,wind_mean_ms:70}, /wind_mean_ms/],
  ['unknown key', {...weather,other:1}, /unknown key/],
  ['15 precipitation values', {...weather,precip_series:Array(15).fill(2)}, /precip_series/],
  ['string number', {...weather,temp_max_c:'14'}, /temp_max_c/],
  ['mean wind exceeds max', {...weather,wind_mean_ms:6}, /wind_mean_ms/],
  ['nonfinite', {...weather,temp_max_c:Infinity}, /temp_max_c/],
  ['series ends on wrong day', {...weather,precip_series:[9]}, /precip_series/],
  ['over 2KB', {...weather,extra:'x'.repeat(2048)}, /2 KB/],
] as const) Deno.test(`330 weather refuses ${name} with reason`, () => {
  const result = validateTestWeather(bad); assertEquals(result.ok,false); if (!result.ok) assertMatch(result.error,reason);
});
for (const [key,value] of [['gauge_band','flood'],['trend','up'],['horizon_days',30],['recent_rain_mm_7d',501],['days_since_rain',61],['forecast_rain_mm_ahead',-1],['unknown',1]] as const)
  Deno.test(`330 river refuses invalid ${key}`, () => assertEquals(validateTestRiver({...river,[key]:value}).ok,false));
Deno.test('330 date validates bounds and actual calendar days', () => {
  for (const date of ['2020-01-01','2030-12-31','2024-02-29']) assertEquals(validateTestDate(date).ok,true);
  for (const date of ['2019-12-31','2031-01-01','2026-02-29','2026-02-30','2026-1-01',1]) assertEquals(validateTestDate(date).ok,false);
});
Deno.test('330 real user silently ignores even invalid test input and never reads stored inputs', async () => {
  const admin = stub(false); assertEquals(await resolveTestInputs(admin,uid,{test_weather:'bad',test_date:'bad'}),null); assertEquals(admin.calls,['test_fixtures']);
});
Deno.test('330 request inputs resolve for a fixture with one fixture lookup', async () => {
  const admin = stub(); const result = await resolveTestInputs(admin,uid,{test_weather:weather,test_date:'2020-01-01'});
  assertEquals(result,{source:'request',label:null,test_date:'2020-01-01',test_weather:weather}); assertEquals(admin.calls,['test_fixtures','advice_test_inputs']);
});
Deno.test('330 stored active inputs resolve without request fields', async () => {
  assertEquals(await resolveTestInputs(stub(true,{active:true,label:'scenario',test_weather:weather}),uid,{}),{source:'stored',label:'scenario',test_weather:weather});
});
Deno.test('330 inactive stored inputs resolve to null', async () => assertEquals(await resolveTestInputs(stub(true,{active:false,test_weather:weather}),uid,{}),null));
Deno.test('330 mixed inputs override stored fields individually and explicit null clears', async () => {
  const result = await resolveTestInputs(stub(true,{active:true,label:'stored',test_date:'2025-01-01',test_weather:weather,test_river:river}),uid,{test_date:'2026-06-01',test_river:null});
  assertEquals(result,{source:'mixed',label:'stored',test_date:'2026-06-01',test_weather:weather});
});
Deno.test('330 invalid fixture input refuses before downstream use', async () => {
  await assertRejects(() => resolveTestInputs(stub(),uid,{test_weather:{}}),TestInputError,'temp_max_c');
});
Deno.test('330 failed fixture lookup fails closed', async () => assertEquals(await isTestLogin(stub(true,null,true),uid),false));
Deno.test('330 guard refuses real users and invalid weather, accepts fixture inputs', async () => {
  assertEquals((await checkTestInputRows(stub(false),[{user_id:uid,test_weather:weather}])).ok,false);
  assertEquals((await checkTestInputRows(stub(),[{user_id:uid,test_weather:{}}])).ok,false);
  assertEquals(await checkTestInputRows(stub(),[{user_id:uid,test_weather:weather,test_river:river,test_date:'2020-01-01'}]),{ok:true});
});

Deno.test('330 river enum fields refuse arrays rather than coercing them to text', () => {
  assertEquals(validateTestRiver({...river,gauge_band:['normal']}).ok,false);
  assertEquals(validateTestRiver({...river,trend:['steady']}).ok,false);
});
