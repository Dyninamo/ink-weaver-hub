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
const enabledHandler = g.__handler333;
await import(`data:application/typescript;base64,${btoa(unescape(encodeURIComponent(src.replace('const PLAN_BY_DAY_V10 = true', 'const PLAN_BY_DAY_V10 = false'))))}`);
const legacyHandler = g.__handler333;
await import(`data:application/typescript;base64,${btoa(unescape(encodeURIComponent(src.replace('const READ_V11 = SAFETY_FIRST_V9', 'const READ_V11 = false').replace('const FLIES_BY_DAY_V12 = SAFETY_FIRST_V9', 'const FLIES_BY_DAY_V12 = false'))))}`);
const pre340Handler = g.__handler333;
const originalFetch = globalThis.fetch;
const masterPlans = JSON.parse(await Deno.readTextFile(new URL('../_shared/plan_engine_plans.json', import.meta.url)));
function masterRows(kind: string) {
  return Object.entries(masterPlans.plans).filter(([key]) => key.startsWith(kind+'__')).flatMap(([key, rows]: any) =>
    rows.map((r: any, slot: number) => ({water_kind:kind, season:key.split('__')[1],slot,label:r[0],rig:r[1],flies:r[2],where_text:r[3],why:r[4],meta:JSON.stringify(r[5])})));
}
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
    advice_tactical_plans: opts.master ? masterRows(facts.kind) : [planRow('Bank'),planRow('Boat',true)].map(r=>({...r,water_kind:facts.kind})),
    wt_condition_advice: [{condition_type:'rainfall',condition_value:'moderate rain',months:'',method_adjustments:'14mm moderate'}],
    flies: flyTables.flies, // the service keeps the catalogue for its lifetime, so every run gives it
    ...opts.tables,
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
    const res = await (opts.pre340 ? pre340Handler : opts.planByDay === false ? legacyHandler : enabledHandler)(new Request('http://stub', {method:'POST',body:JSON.stringify({venue_id:'TEST',test_date:opts.date??'2027-07-15',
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
  assert(rising.safety_lines.some((l:any)=>l.id==='mark_edge'));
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

Deno.test('336 handler: strong May wind uses master reservoir variants; rollback keeps seasonal rows and omits v2 fields', async()=>{
  const opts = {master:true,date:'2027-05-20',weather:{wind_mean_ms:9,wind_max_ms:12}};
  const on = await run(opts);
  const off = await run({...opts,planByDay:false});
  assert(on.tactical_plan.some((r:any)=>r.variant != null), JSON.stringify(on.tactical_plan));
  assertEquals(on.tactical_plan.filter((r:any)=>r.variant != null).map((r:any)=>[r.variant,r.expect]), [['strong_wind',null],['big_wave',null]]);
  assert(on.tactical_plan[0].rig.includes('Midge-tip or sink-tip'));
  assert(!('plan_dropped' in off));
  assert(off.tactical_plan.every((r:any)=>!('variant' in r) && !('expect' in r)));
  const {dayPlan} = await import('../_shared/plan_engine.ts');
  const {buildPlanDoc} = await import('../_shared/plan_venue.ts');
  const {planTextFiller} = await import('../_shared/advice_templates.ts');
  const fill = planTextFiller({}); // no direction in this scenario: legacy substitutes "prevailing"
  const seasonal = dayPlan(buildPlanDoc(masterRows('stillwater_large')), {kind:'stillwater_large',lat:52,lon:-1,boats:1},opts.date);
  assertEquals(off.tactical_plan.map((r:any)=>({label:r.label,rig:r.rig,flies:r.flies,where:r.where,why:r.why,from:r.from,to:r.to,fly_names:r.fly_names,notes:r.notes})),
    seasonal.rows.map(r=>({label:fill(r.label),rig:fill(r.rig),flies:fill(r.flies_text),where:fill(r.where),why:fill(r.why),from:r.from,to:r.to,fly_names:r.flies,notes:r.notes})));
});
Deno.test('336 handler: calm July wild loch drops dapping with the master reason',async()=>{
  const on = await run({master:true,date:'2027-07-15',facts:{kind:'stillwater_wild'},weather:{wind_mean_ms:1,wind_max_ms:2}});
  assertEquals(on.plan_dropped, [{slot:2,label:'Day, from a boat in a big wave',variant:'no_wave',reason:'No dapping today: it needs a steady breeze to carry the floss. Fish a dry fly or small wets from the boat instead.'}]);
  const drops = masterRows('stillwater_wild').flatMap((r:any)=>JSON.parse(r.meta).variants??[]).filter((v:any)=>v.drop).map((v:any)=>v.drop);
  for (const r of on.plan_dropped) assert(drops.includes(r.reason));
});
Deno.test('336 handler: unknown weather retains identical seasonal content apart from additive fields',async()=>{
  const opts = {master:true,noWeather:true,date:'2027-07-15',facts:{lat:52,lon:-1}};
  const on = await run(opts), off = await run({...opts,planByDay:false});
  assertEquals(on.plan_dropped,[]);
  for(const r of on.tactical_plan) { assertEquals(r.variant,null); assertEquals(r.expect,null); delete r.variant; delete r.expect; }
  delete on.plan_dropped; delete on.generated_at; delete off.generated_at;
  assertEquals(on,off);
});

Deno.test('343 handler: high/rising chalk warns about wading, retaining the plan', async()=>{
  for (const type of [4]) for (const trend of ['steady','rising']) {
    const a = await run({type,facts:{kind:type===4?'river_chalk':'river_limestone'},rc:{band_source:'test',band:'high',projected_trend:trend}});
    assertEquals(a.day_state.river.wade,'care');
    assertEquals(a.safety_lines[0].id,'river_high');
    assertEquals(a.safety_lines[0].kind,'warning');
    assert(a.safety_lines.some((l:any)=>l.id==='mark_edge'));
    assertEquals(a.tactical_plan.length,2);
    assertEquals(a.plan_message,null);
  }
});

Deno.test('339 handler: reads venue response from existing facts row', async()=>{
  for (const [type,response,id] of [[6,'groundwater','river_high'],[6,null,'river_rising'],[4,null,'river_high']]) {
    const a = await run({type,facts:{response},rc:{band_source:'test',band:'high',projected_trend:'rising'}});
    assertEquals(a.safety_lines[0].id,id);
    assertEquals(a.safety_lines[0].kind,'warning');
    assert(!a.safety_lines.some((l:any)=>l.id===(id==='river_high'?'river_rising':'river_high')));
    assertEquals(a.tactical_plan.length,2);
  }
});

const rules340 = [['temperature','mild',5],['wind','light',3],['rainfall','dry',2],['water_temp','optimal water',1]]
  .map(([condition_type,condition_value,catch_modifier])=>({condition_type,condition_value,catch_modifier,months:''}));
const mild = {temp_max_c:16,temp_min_c:10,past_air_mean_c:13,precip_mm:0,precip_series:[0,0,0,0,0,0,0,0]};
Deno.test('340 handler: one read line per topic, rules by class, versions; closed and stopped are empty', async()=>{
  const {ADVICE_BANDS} = await import('../_shared/advice_bands.ts');
  const {READ_LINES} = await import('../_shared/read_lines_data.ts');
  const {composeRead} = await import('../_shared/read_lines.ts');
  const a = await run({weather:mild,tables:{wt_condition_advice:rules340}});
  assert(a.read_lines.length>0); assertEquals(a.read_lines, composeRead(a.day_state,READ_LINES,false));
  assertEquals(a.read_text,a.read_lines.map((l:any)=>l.text).join(' '));
  assertEquals(a.condition_advice.map((r:any)=>r.condition_type),['water_temp','wind','rainfall','temperature']);
  assertEquals(a.versions,{bands:ADVICE_BANDS.version,read_lines:READ_LINES._about});
  for (const opts of [{facts:{closure:'{"text":"Closed permanently"}'}},{type:3,rc:{band_source:'gauge',band:'spate',projected_trend:'steady'}}]) {
    const shut = await run({...opts,tables:flyTables}); assertEquals([shut.read_lines,shut.read_text,shut.flies_today,shut.changed_today],[[],null,[],[]]);
  }
  const off = await run({pre340:true,weather:mild,tables:{wt_condition_advice:rules340,...flyTables}});
  assert(!('read_lines' in off)); assert(off.read_text.length>0); assert(off.read_text!==a.read_text);
  assertEquals(off.condition_advice[0].condition_type,'temperature');
  assertEquals([off.flies_today,off.changed_today],[[],[]]);
});
const flyTables = {
  flies:[{name:'Pheasant Tail',aliases:['PTN'],category:'Nymph',sub_category:'Upwing',hook_size_min:10,hook_size_max:18,weights:['unweighted','brass','tungsten']},
    {name:'Plain Fly',aliases:[],category:'Dry',sub_category:null,hook_size_min:null,hook_size_max:null,weights:[]},
    {name:'Booby',aliases:[],category:'Lure',sub_category:null,hook_size_min:8,hook_size_max:12,weights:[]},
    {name:"Hare's Ear",aliases:['GRHE'],category:'Nymph',sub_category:null,hook_size_min:10,hook_size_max:16,weights:['unweighted','tungsten']}],
  fly_month_rank:[{pattern_name:'Plain Fly',rank:1},{pattern_name:'Pheasant Tail',rank:2},{pattern_name:'Booby',rank:3,ban_classes:['buoyant_lure']}],
};
Deno.test('341 handler: a fining-down river dresses the list; unknown sizes stay null; bans hold', async()=>{
  const a = await run({type:3,weather:{...mild,precip_series:[0,0,0,0,8,8,0,0]},facts:{method_bans:'["buoyant_lure"]'},tables:flyTables});
  assertEquals(a.day_state.river.phase,'fining_down');
  const fly = (n:string)=>a.flies_today.find((f:any)=>f.name===n);
  assertEquals([fly('Pheasant Tail').size,fly('Pheasant Tail').weight],['10-12','tungsten']);
  assertEquals([fly('Plain Fly').size,fly('Plain Fly').weight],[null,null]);
  assertEquals(fly('Booby'),undefined);
  assert(a.changed_today.length>0 && a.changed_today.length<=3);
});
Deno.test('342 handler: plan rows with a variant follow the fly reasons, by name without their times', async()=>{
  const a = await run({master:true,date:'2027-05-20',weather:{...mild,wind_mean_ms:1,wind_max_ms:2},tables:flyTables});
  const {dressFlies} = await import('../_shared/fly_dress.ts'); const {FLY_RULES} = await import('../_shared/fly_rules_data.ts');
  const rows = a.tactical_plan.filter((r:any)=>r.variant);
  assert(rows.length>0 && rows.every((r:any)=>/^\d\d:\d\d - \d\d:\d\d\n/.test(r.label)));
  const reasons = dressFlies([],a.day_state,FLY_RULES).changes;
  assert(reasons.length>0 && reasons.length<3);
  assertEquals(a.changed_today,[...reasons,...rows.map((r:any)=>`${r.label.split('\n')[1]}: changed for today`)].slice(0,3));
  assert(a.changed_today.every((c:string)=>!c.includes('\n') && !/\d\d:\d\d/.test(c)));
});
Deno.test('342 handler: the label "12:07 - 18:35\\nDay" reads "Day: changed for today"', async()=>{
  // A light wind fires the variant; the row runs from 12:07 to 18:35.
  const meta = {window:{from:'12:07',to:'18:35'},flies:['Buzzer'],variants:[{id:'test',when:{wind:['light']},why:'w'}]};
  const a = await run({weather:mild,tables:{...flyTables,advice_tactical_plans:[{...planRow('Day'),meta:JSON.stringify(meta)}]}});
  assertEquals(a.tactical_plan.map((r:any)=>[r.label,r.variant]),[['12:07 - 18:35\nDay','test']]);
  assert(a.changed_today.includes('Day: changed for today'),JSON.stringify(a.changed_today));
});
Deno.test('342 handler: the card\'s own list is dressed; without one, the recommended list is', async()=>{
  const fly_month_rank = [...flyTables.fly_month_rank,{pattern_name:"Hare's Ear",rank:4}];
  const go = (f:any[])=>run({type:3,weather:{...mild,precip_series:[0,0,0,0,8,8,0,0]},facts:{method_bans:'["buoyant_lure"]'},
    tables:{...flyTables,fly_month_rank,venue_slices:{advice:{f}}}});
  const own = await go([{n:'Pheasant Tail'},{n:"Hare's Ear"},{n:'Booby'}]);
  assertEquals(own.venue_flies.map((f:any)=>f.n),['Pheasant Tail',"Hare's Ear"]);
  assertEquals(own.flies_today.map((f:any)=>f.name).sort(),["Hare's Ear",'Pheasant Tail']);
  const pt = own.flies_today.find((f:any)=>f.name==='Pheasant Tail'), he = own.flies_today.find((f:any)=>f.name==="Hare's Ear");
  assertEquals([pt.size,pt.weight],['10-12','tungsten']); assertEquals([he.size,he.weight],['10-12','tungsten']);
  const none = await go([]);
  assertEquals(none.venue_flies,[]);
  assertEquals(none.flies_today.map((f:any)=>f.name).sort(),none.fly_recommendations.map((f:any)=>f.fly_name).sort());
  assert(none.flies_today.some((f:any)=>f.name==='Plain Fly'));
});
