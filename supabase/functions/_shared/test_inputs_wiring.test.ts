import { assertEquals, assert, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { resolveTestInputs, isTestLogin } from './test_inputs.ts';
import { advicePressure, classifyPressure } from '../get-venue-advice/pressure.ts';
import { precipText } from '../get-venue-advice/day.ts';
import { hhmm, sunAnchors } from './plan_engine.ts';
import { adviceBandOf, GAUGE_BAND_TEXT } from '../get-river-conditions/bands.ts';
const venue = await Deno.readTextFile(new URL('../get-venue-advice/index.ts',import.meta.url));
const river = await Deno.readTextFile(new URL('../get-river-conditions/index.ts',import.meta.url));
const admin = await Deno.readTextFile(new URL('../admin-upsert/index.ts',import.meta.url));
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
const weather = {temp_max_c:14,temp_min_c:6,wind_mean_ms:3,wind_max_ms:5,pressure_hpa:1015,precip_mm:2};
function stub(test: boolean, stored: unknown = null) {
  return { from(table: string) { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({data: table === 'test_fixtures' ? test ? {id:'test'} : null : stored,error:null}) }; return q; } };
}
const setupSource = venue.slice(venue.indexOf('    // Per prompt 190:'),venue.indexOf('    // 264: the response'))
  .replace(/ as string \| undefined/g,'').replace(/ as string/g,'');
const setup = new AsyncFunction('req','corsHeaders','headers','requireUser','createClient','requireEnv','readJsonBody','isTestLogin','resolveTestInputs','tomorrow','dateInWindow','SAFE_CACHE_V7','SAVE_QUERY_V5','VENUE_NAME_MAX',setupSource+'\nreturn { date, testCaller, testInputs, includeProse, saveQuery };');
const run = (test:boolean, body:unknown, stored:unknown = null) => setup({}, {}, {}, async()=>({user:{id:'test'}}),()=>stub(test,stored),()=>'',async()=>body,isTestLogin,resolveTestInputs,()=> '2026-12-31', (d:string)=>d==='2026-12-31',true,true,255);
Deno.test('330 deployed advice setup ignores real-user test fields byte-for-byte', async () => {
  const base = await run(false,{date:'2026-12-31',include_prose:true,save_query:true});
  assertEquals(await run(false,{date:'2026-12-31',include_prose:true,save_query:true,test_date:'invalid',test_weather:'invalid'}),base);
});
Deno.test('330 deployed advice setup uses any-date override and disables prose and saving', async () => {
  const r = await run(true,{test_date:'2020-01-01',test_weather:weather,include_prose:true,save_query:true});
  assertEquals(r.date,'2020-01-01'); assertEquals(r.includeProse,false); assertEquals(r.saveQuery,false);
});
Deno.test('330 deployed advice setup uses stored scenarios when apps send no test fields', async () => {
  const r = await run(true,{date:'2026-12-31',save_query:true},{active:true,test_date:'2025-06-01',test_weather:weather});
  assertEquals(r.date,'2025-06-01'); assertEquals(r.testInputs.source,'stored'); assertEquals(r.includeProse,false); assertEquals(r.saveQuery,false);
});
Deno.test('330 deployed quota is 20000 for test logins even without overrides, 200 otherwise', async () => {
  const call = venue.match(/consumeAiQuota\(sb, auth.user.id, testCaller \?[^\n]+?\)/)?.[0]; assert(call);
  const evaluate = new AsyncFunction('consumeAiQuota','sb','auth','testCaller','BUILD_DAILY_CAP','return '+call);
  for (const test of [true,false]) {
    let args: unknown[] = []; await evaluate((...a: unknown[])=>{args=a;return true;},{},{user:{id:'uid'}},test,200);
    assertEquals(args.slice(1),['uid',test?'get-venue-advice-test':'get-venue-advice-build',test?20000:200]);
  }
});
Deno.test('330 deployed test weather uses real classifiers, sun times and documented defaults', () => {
  const classifiers = venue.slice(venue.indexOf('function classifyTemp'),venue.indexOf('// 261: bands'))
    .replace(/: number/g,'');
  const builder = venue.slice(venue.indexOf('function weatherFromTest'),venue.indexOf('/* ── 311:'))
    .replace('input: TestWeather, lat: number, lon: number, date: string): Weather','input, lat, lon, date)').replace('})!','})');
  const build = new Function('sunAnchors','hhmm','advicePressure','ADVICE_V3','precipText','SAFETY_FIRST_V9',classifiers+builder+'\nreturn weatherFromTest;')(sunAnchors,hhmm,advicePressure,true,precipText,true);
  const w = build(weather,52,-1,'2025-06-01');
  assertEquals(w.temp_avg_c,10); assertEquals(w.target_air_mean_c,10); assertEquals(w.past_air_mean_c,10);
  assertEquals(w.precip_series,[2]); assertEquals(w.cloud_cover_pct,null); assertEquals(w.wind_direction_deg,null);
  assertEquals(w.bands,{temp:'cool',wind:'light',pressure:'medium',precip:'light rain'});
  assertMatch(w.sunrise,/^2025-06-01T\d\d:\d\d$/); assertMatch(w.sunset,/^2025-06-01T\d\d:\d\d$/);
  assertEquals(build({...weather,past_air_mean_c:7,cloud_cover_pct:80,wind_direction_deg:270,precip_series:[9,2]},52,-1,'2025-06-01').past_air_mean_c,7);
});
Deno.test('330 deployed weather fetch bypass and river forwarding use resolved inputs only', async () => {
  const start = venue.indexOf('      testInputs?.test_weather'); const end = venue.indexOf(',\n      // confidence',start); assert(start>0 && end>start);
  const expr = venue.slice(start,end);
  const choose = new AsyncFunction('testInputs','weatherFromTest','venue','date','fetchWeather','sb','return '+expr);
  let fetches=0;
  const fetchWeather=()=>{fetches++;return 'real'};
  assertEquals(await choose({test_weather:weather},()=> 'test',{latitude:52,longitude:-1},'2025-06-01',fetchWeather,{}),'test'); assertEquals(fetches,0);
  assertEquals(await choose(null,()=> 'test',{latitude:52,longitude:-1},'2026-12-31',fetchWeather,{}),'real'); assertEquals(fetches,1);
  assertMatch(venue,/date, \.\.\.\(testInputs \? \{ test_date: testInputs.test_date, test_river: testInputs.test_river \}/);
});
Deno.test('330 deployed river branch executes existing inference with no gauge or rainfall fetch', async () => {
  const start = river.indexOf('    // 330: use the existing inference'); const end = river.indexOf('    let decision:',start); assert(start>0 && end>start);
  let inference = river.slice(river.indexOf('function project('),river.indexOf('// ---------- Handler'));
  inference = inference.replace(/: Trend \| "spate risk"/g,'').replace(/: Trend/g,'').replace(/: number \| null/g,'').replace(/: number/g,'').replace(/: GaugeBand \| null/g,'').replace(/: Band/g,'').replace(/: string/g,'').replace(/: Record<Band, string>/g,'');
  const execute = new AsyncFunction('testInputs','venueId','venueReader','corsHeaders','adviceBandOf','GAUGE_BAND_TEXT',inference+river.slice(start,end));
  for (const chalk of [false,true]) {
    const reader = { from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{kind:chalk?'river_chalk':'river_spate'}})})})}) };
    const response = await execute({test_river:{gauge_band:'high',trend:'rising',recent_rain_mm_7d:30,days_since_rain:null,forecast_rain_mm_ahead:30,horizon_days:1}},'venue',reader,{},adviceBandOf,GAUGE_BAND_TEXT);
    const out = (await response.json()).river_conditions;
    assertEquals(out.projected_trend,chalk?'rising':'spate risk'); assertEquals(out.band,'high'); assertEquals(out.band_source,'test'); assertEquals(out.gauge_source,'test');
    assertEquals(out.station,{label:'TEST',river:null,distance_km:0,source:'test',feed:null}); assertEquals('level' in out,false); assertEquals('flow' in out,false); assert(typeof out.advice==='string');
  }
  assert(end<river.indexOf('const plan = gaugePlan'));
});
Deno.test('330 deployed admin gate rejects either delete option and enforces user_id conflict before writes', () => {
  const start = admin.indexOf('    const isTestInputs'); const end = admin.indexOf('    const isFixtures',start); assert(start>0 && end>start);
  const gate = new Function('table','TEST_INPUTS_TABLE','delete_ids','delete_where_not_null','on_conflict','jsonResp', admin.slice(start,end));
  for (const [ids,where,conflict] of [[['uid'],undefined,undefined],[undefined,'user_id',undefined],[undefined,undefined,'id']]) {
    const result=gate('advice_test_inputs','advice_test_inputs',ids,where,conflict,(body:unknown,status:number)=>({body,status})); assertEquals(result.status,400);
  }
  assertEquals(gate('advice_test_inputs','advice_test_inputs',undefined,undefined,'user_id',()=>null),undefined);
  assert(admin.indexOf('await checkTestInputRows')<admin.indexOf('let deleted:')); assertMatch(admin,/isTestInputs \? \{ onConflict: "user_id" \}/);
});

Deno.test('330 deployed response marker is absent for real answers and accurate for tests', () => {
  const start = venue.indexOf('      if (testInputs) structured =');
  const end = venue.indexOf('      if (!saveQuery)',start); assert(start>0 && end>start);
  const mark = new Function('testInputs','structured','date',venue.slice(start,end)+'\nreturn structured;');
  assertEquals(mark(null,{prose:null},'2026-12-31'),{prose:null});
  assertEquals(mark({source:'mixed',label:'scenario',test_weather:weather},{prose:null},'2025-06-01'),{prose:null,test_inputs:{source:'mixed',label:'scenario',date:'2025-06-01',weather:true,river:false}});
});
