// 333: run the whole deployed handler with all external services stubbed; no live calls.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
const g = globalThis as any;
const url = new URL('./index.ts', import.meta.url);
let src = await Deno.readTextFile(url);
const stubs: Record<string,string> = {
  createClient: '() => ({ from: t => globalThis.__table333(t) })',
  requireUser: 'async () => ({user: {id:"fixture",email:"test@example.invalid"}})',
  requireEnv: '() => "stub"',
  consumeAiQuota: 'async () => true',
  pickUsableVenue: 'async (_s, rows) => rows?.[0] ?? null',
  getMet: 'async () => { throw new Error("Unexpected weather fetch"); }',
  callAnthropic: 'async () => { throw new Error("Unexpected paid call"); }',
};
const seen: string[] = [];
src = src.replace(/^import \{([^}]*)\} from ['"]([^'"]+)['"];?$/gm, (_m,names,from) => {
  const keep = names.split(',').map((n: string)=>n.trim()).filter((n: string)=>n && !(n in stubs && seen.push(n)));
  return keep.length ? `import { ${keep.join(',')} } from ${JSON.stringify(from.startsWith('.') ? new URL(from,url).href : from)};` : '';
});
src = src.replace(/^import type \{([^}]*)\} from ['"](\.[^'"]+)['"];?$/gm, (_m,n,from)=>`import type {${n}} from ${JSON.stringify(new URL(from,url).href)};`);
src = seen.map(n=>`const ${n}: any = ${stubs[n]};`).join('\n')+'\n'+src.replace('Deno.serve(', 'globalThis.__capture333(');
g.__capture333 = (h: any) => { g.__handler333 = h; };
await import(`data:application/typescript;base64,${btoa(unescape(encodeURIComponent(src)))}`);
const originalFetch = globalThis.fetch;
const weather = { temp_max_c: 12, temp_min_c: 8, wind_mean_ms: 3, wind_max_ms: 4, precip_mm: 14, pressure_hpa: 1015,
  past_air_mean_c: 10, precip_series: [0,0,0,0,0,0,0,14], cloud_cover_pct: 50 };
function planRow(label: string, boat = false) {
  return { water_kind: 'stillwater_large', season: 'summer', slot: boat?1:0, label, rig:'r', flies:'Buzzer',where_text:'w',why:'y',
    meta: JSON.stringify({window:{from:'09:00',to:'12:00'},flies:['Buzzer'],...(boat?{requires:{access:'boat'}}:{})}) };
}
async function run(opts: any = {}) {
  const type = opts.type ?? 2;
  const facts = { boats:1, kind:type===2?'stillwater_large':'river_spate', ...opts.facts };
  const rows: any = {
    test_fixtures: {id:'fixture'}, advice_test_inputs: null,
    venues_new: [{venue_id:'TEST',name:'Test Water',water_type_id:type,latitude:opts.noWeather?0:52,longitude:-1}],
    venue_plan_facts: facts,
    advice_tactical_plans: [planRow('Bank'),planRow('Boat',true)].map(r=>({...r,water_kind:facts.kind})),
    wt_condition_advice: [{condition_type:'rainfall',condition_value:'moderate rain',months:'',method_adjustments:'14mm moderate'}],
  };
  g.__table333 = (name: string) => {
    const data = rows[name] ?? [];
    const q: any = new Proxy({}, {get(_t,k) {
      if(k==='then') return (ok:any)=>ok({data,error:null});
      if(k==='maybeSingle' || k==='single') return async()=>({data:Array.isArray(data)?data[0]??null:data,error:null});
      return ()=>q;
    }}); return q;
  };
  globalThis.fetch = (async () => new Response(JSON.stringify(opts.rc ? {river_conditions:opts.rc} : {}))) as any;
  try {
    const res = await g.__handler333(new Request('http://stub', {method:'POST',body:JSON.stringify({venue_id:'TEST',test_date:opts.date??'2027-07-15',
      ...(opts.noWeather?{}:{test_weather:{...weather,...opts.weather}}), include_prose:true})}));
    const body = await res.json(); assertEquals(res.status,200,JSON.stringify(body)); return body;
  } finally { globalThis.fetch=originalFetch; }
}
Deno.test('333 handler: gale drops boat rows before engine; strong keeps them with warning; rule rain agrees', async()=>{
  const gale = await run({weather:{wind_mean_ms:12,wind_max_ms:13}});
  assertEquals(gale.tactical_plan.length,1); assert(gale.tactical_plan[0].label.includes('Bank'));
  assertEquals(gale.safety_lines[0].id,'boats_off');
  assertEquals(gale.weather.rule_bands.rainfall,'moderate rain'); assertEquals(gale.weather.bands.precip,'moderate rain');
  assertEquals(gale.condition_advice[0].method_adjustments,'14mm moderate');
  const strong = await run({weather:{wind_mean_ms:9,wind_max_ms:12}});
  assertEquals(strong.tactical_plan.length,2); assertEquals(strong.safety_lines[0].id,'boats_warning');
});
Deno.test('333 handler: flood and model-hot river stop all plans/read text; rising keeps plan', async()=>{
  const flooded = await run({type:3,rc:{band_source:'gauge',band:'spate',projected_trend:'steady'}});
  assertEquals([flooded.tactical_plan,flooded.read_text,flooded.plan_message],[[],null,'River in flood']);
  const hot = await run({type:3,weather:{temp_max_c:30,temp_min_c:26,past_air_mean_c:28}});
  assertEquals([hot.tactical_plan,hot.read_text,hot.plan_message],[[],null,'Too warm for trout']);
  assertEquals(hot.day_state.water_temp.capped,true);
  const rising = await run({type:3,rc:{band_source:'test',band:'high',projected_trend:'rising'}});
  assertEquals(rising.tactical_plan.length,2); assertEquals(rising.day_state.rule_bands.river_state,'river high');
  assertEquals(rising.safety_lines[0].id,'river_rising');
});
Deno.test('333 handler: closure, closed day and migratory-only day suppress safety and plans', async()=>{
  const shut = await run({facts:{closure:'{"text":"Closed permanently"}'},weather:{wind_mean_ms:12,wind_max_ms:13}});
  assertEquals([shut.season_status,shut.plan_message,shut.safety_lines,shut.tactical_plan],['closed','Closed permanently',[],[]]);
  const closedDay = await run({facts:{closed_days:JSON.stringify([{dates:['07-15']}])},weather:{wind_mean_ms:12,wind_max_ms:13}});
  assertEquals([closedDay.safety_lines,closedDay.tactical_plan],[[],[]]);
  const seasons = JSON.stringify({brown_trout:['03-22','09-30'],salmon:['02-01','10-31'],sea_trout:['04-03','10-31']});
  const mig = await run({type:3,date:'2027-02-10',facts:{seasons}});
  assertEquals(mig.season_status,'migratory_only'); assertEquals(mig.safety_lines,[]); assertEquals(mig.tactical_plan,[]);
  assertEquals(mig.plan_message,'The trout and grayling season is closed until 22 March. The salmon season is open; advice for it is on its way.');
});
Deno.test('333 handler: no forecast still classifies once with no invented wind',async()=>{
  const a = await run({noWeather:true});
  assertEquals(a.weather,null); assertEquals(a.day_state.wind.mean_mph,null); assertEquals(a.safety_lines[0].id,'no_forecast');
});
