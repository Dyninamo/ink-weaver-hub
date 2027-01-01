import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { buildDay, riverInput, safetyLines, seasonPresentation, precipText } from './day.ts';
import { seasonStatus } from '../_shared/plan_venue.ts';
import { dayState } from '../_shared/day_state.ts';
import { ADVICE_BANDS } from '../_shared/advice_bands.ts';
const tyne: Record<string, [string, string]> = { brown_trout: ['03-22', '09-30'], salmon: ['02-01', '10-31'], sea_trout: ['04-03', '10-31'] };
Deno.test('333 Tyne seasons and exact migratory-only message', () => {
  const gate = seasonStatus(tyne, '2027-02-10');
  assertEquals(gate, { open: false, reopens: '03-22', migratory: ['salmon', 'sea_trout'], migratory_open: ['salmon'] });
  assertEquals(seasonPresentation(gate, { open: true, text: null }, null), {
    closed: true, status: 'migratory_only', species_note: null,
    message: 'The trout and grayling season is closed until 22 March. The salmon season is open; advice for it is on its way.',
  });
  const november = seasonStatus(tyne, '2027-11-10');
  assertEquals(november.migratory_open, []);
  assertEquals(seasonPresentation(november, { open: true, text: null }, null).message, 'Closed until 22 March');
  assertEquals(seasonStatus({ brown_trout: ['03-22', '09-30'] }, '2027-02-10').migratory, []);
});
Deno.test('333 known migratory species note and closure priority', () => {
  const gate = seasonStatus(tyne, '2027-06-01');
  assertEquals(seasonPresentation(gate, { open: true, text: null }, null).species_note, {
    id: 'trout_only', text: 'This advice is for trout and grayling. Advice for salmon and sea trout here is on its way.',
  });
  assertEquals(seasonPresentation(gate, { open: true, text: null }, '{"text":"Fishery shut"}'), {
    closed: true, message: 'Fishery shut', status: 'closed', species_note: null,
  });
  assertEquals(seasonPresentation(gate, { open: false, text: 'Closed on Mondays' }, null).message, 'Closed on Mondays');
});
Deno.test('333 river input: live/test gauge, projections, spate risk and rain exclusion', () => {
  assertEquals(riverInput({ band: 'high', projected_trend: 'rising', band_source: 'gauge' }, '2027-06-01', '2027-06-01'), {
    gauge_band: 'high', trend: 'rising', basis: 'gauge', as_of: null,
  });
  assertEquals(riverInput({ band: 'normal', projected_trend: 'spate risk', band_source: 'gauge' }, '2027-06-03', '2027-06-01'), {
    gauge_band: 'high', trend: 'rising', basis: 'projection', as_of: null,
  });
  assertEquals(riverInput({ band: 'spate', projected_trend: 'spate risk', band_source: 'test', flow: { latest_date: 'reading' } }, '2027-05-01', '2027-06-01'), {
    gauge_band: 'spate', trend: 'rising', basis: 'gauge', as_of: 'reading',
  });
  assertEquals(riverInput({ band_source: 'rain' }, '2027-06-01', '2027-06-01'), null);
});
Deno.test('333 exact strong-wind loch line from master case', async () => {
  const { cases } = JSON.parse(await Deno.readTextFile(new URL('../_shared/day_state_cases.json', import.meta.url)));
  const c = cases.find((c: any) => c.scenario === 'strong_wind' && c.facts.water_type_id === 7);
  const lines = safetyLines(dayState(c.raw, c.facts, ADVICE_BANDS));
  assertEquals(lines, [{ id: 'boats_warning', kind: 'warning', title: 'Strong wind for boats',
    text: 'Strong wind (20 mph, gusting 27). Check with the lodge before going out; stay seated, lifejacket on, and keep to sheltered drifts.' }]);
  assertEquals(safetyLines(dayState(c.raw, c.facts, ADVICE_BANDS), true), []);
});
Deno.test('333 missing weather stays unknown, chalk ignores rain, heavy starts at 15', () => {
  const day = buildDay('2027-06-01', '2027-06-01', null, null, false, null, 1, null);
  assertEquals(day.lines.map((l: any) => l.id), ['no_forecast']);
  assertEquals(day.wind.mean_mph, null);
  assertEquals(buildDay('2027-06-01', '2027-06-01', { precip_mm: 30, precip_series: Array(8).fill(30) }, null, false, null, 4, null).river.phase, null);
  assertEquals([precipText(0.4), precipText(0.5), precipText(5), precipText(14), precipText(15)], ['dry', 'light rain', 'moderate rain', 'moderate rain', 'heavy rain']);
  assert(safetyLines(buildDay('2027-06-01', '2027-06-01', {}, 20, true, null, 3, null)).find((l: any) => l.id === 'river_too_warm')!.text.includes('20 C'));
});
Deno.test('333 deployed prose guard blocks flood/hot stops without quota or paid calls, but keeps warning-day prose', async () => {
  const source = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  const block = source.slice(source.indexOf('    /* ── optional prose generation'), source.indexOf('    return await respond(structured)')).replaceAll(' as string | null', '');
  const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
  const execute = new AsyncFunction('includeProse','ADVICE_V3','seasonClosed','stopLine','structured','v3','consumeAiQuota','sb','auth','callAnthropic','PROSE_SYSTEM','buildProsePrompt','AI_QUOTA_EXCEEDED_MESSAGE',block+'\nreturn structured;');
  for (const [closed, stop, expected] of [[false,'river_flood',false],[false,'river_too_warm',false],[true,null,false],[false,null,true]]) {
    let quota = 0, paid = 0;
    const result = await execute(true,true,closed,stop ? {id:stop} : null,{}, {plan_message:stop??'Closed'},
      async()=>{quota++;return true;},{},{user:{id:'test'}},async()=>{paid++;return {text:'Normal prose'};},'',()=>'', 'Quota exceeded');
    assertEquals([quota,paid],expected?[1,1]:[0,0]);
    if (!expected) assertEquals(result.prose_note,stop??'Closed');
    else assertEquals(result.prose,'Normal prose');
  }
});

Deno.test('343 groundwater limestone: high water warns about wading and keeps mark-edge', () => {
  for (const trend of ['steady','rising','falling']) {
    const state = dayState({river:{gauge_band:'high',trend,basis:'gauge'}}, {water_type_id:6,response:'groundwater'}, ADVICE_BANDS);
    const lines = safetyLines(state);
    assertEquals(state.river.wade,'care');
    assertEquals(lines[0], {id:'river_high',kind:'warning',title:'High water',text:'The river is high, so wading is more dangerous than usual, even if it is falling. Take extra care, and keep back from soft and undercut edges.'});
    assert(lines.some((l: { id: string })=>l.id==='mark_edge'));
  }
});

Deno.test('343 high falling freestone has one high-water warning, not rising or flood', () => {
  const state = dayState({river:{gauge_band:'high',trend:'falling',basis:'gauge'}}, {water_type_id:3}, ADVICE_BANDS);
  const lines = safetyLines(state);
  assertEquals(lines.filter((l: {id:string}) => l.id === 'river_high').length, 1);
  assertEquals(lines.find((l: {id:string}) => l.id === 'river_high')!.kind, 'warning');
  assert(!lines.some((l: {id:string}) => l.id === 'river_rising' || l.id === 'river_flood'));
});

Deno.test('339 adapter: venue response overrides limestone default; null preserves limestone and chalk defaults', () => {
  const river = { band_source: 'test', band: 'high', projected_trend: 'rising' };
  for (const [type, response, expected] of [[6, 'groundwater', 'river_high'], [6, null, 'river_rising'], [4, null, 'river_high']] as const) {
    const state = buildDay('2027-06-01', '2027-06-01', null, null, false, river, type, null, response);
    const ids = safetyLines(state).map((l: { id: string }) => l.id);
    assert(ids.includes(expected), JSON.stringify(ids));
    assert(!ids.includes(expected === 'river_high' ? 'river_rising' : 'river_high'), JSON.stringify(ids));
  }
});
