// 333: adapt service facts to master's unchanged classifier; no invented observations.
import { dayState, bandOf, type DayRaw } from '../_shared/day_state.ts';
import { ADVICE_BANDS } from '../_shared/advice_bands.ts';
import { CARD_LINES } from '../_shared/card_lines.ts';
import { closedUntilText, jsonText, type SeasonStatus } from '../_shared/plan_venue.ts';

export interface RiverAnswer {
  band_source?: string; band?: string; projected_trend?: string;
  level?: { latest_date?: string | null }; flow?: { latest_date?: string | null };
}
export function riverInput(rc: RiverAnswer | null | undefined, date: string, today: string): DayRaw['river'] {
  if (!rc || !['gauge', 'test'].includes(rc.band_source ?? '')) return null;
  const spate = rc.projected_trend === 'spate risk';
  const trend = spate ? 'rising' : ['rising', 'falling', 'steady'].includes(rc.projected_trend ?? '') ? rc.projected_trend! : 'steady';
  const gauge_band = spate && rc.band !== 'spate' ? 'high' : rc.band ?? null;
  return { gauge_band, trend, basis: date <= today ? 'gauge' : 'projection', as_of: rc.level?.latest_date ?? rc.flow?.latest_date ?? null };
}
export interface DayWeather {
  wind_mean_ms?: number | null; wind_max_ms?: number | null; cloud_cover_pct?: number | null;
  temp_avg_c?: number | null; temp_max_c?: number | null; temp_min_c?: number | null;
  past_air_mean_c?: number | null; precip_mm?: number | null; precip_series?: number[];
}
export function buildDay(date: string, today: string, weather: DayWeather | null, water: number | null, capped: boolean,
  rc: RiverAnswer | null, waterTypeId: number, boats: number | null | undefined,
  response: 'groundwater' | 'rain_fed' | null = null) {
  const raw: DayRaw = {
    date, wind_ms: weather?.wind_mean_ms ?? null, gust_ms: weather?.wind_max_ms ?? null, wind_from: null,
    cloud_pct: weather?.cloud_cover_pct ?? null, air_mean_c: weather?.temp_avg_c ?? null,
    air_max_c: weather?.temp_max_c ?? null, air_min_c: weather?.temp_min_c ?? null,
    air_past5_mean_c: weather?.past_air_mean_c ?? null, rain_mm: weather?.precip_mm ?? null,
    rain_7d: weather?.precip_series?.length === 8 ? weather.precip_series.slice(0, 7) : null,
    thunder: null, water_c: water, water_source: 'model', water_capped: capped,
    river: riverInput(rc, date, today),
  };
  return dayState(raw, { water_type_id: waterTypeId, boats: boats == null ? null : !!boats, response: response ?? null }, ADVICE_BANDS);
}
export function safetyLines(state: ReturnType<typeof dayState>, closed = false) {
  if (closed) return [];
  const stopC = ADVICE_BANDS.water_temp.ladders.river_trout.find(b => b[0] === 'hot')![1];
  return state.lines.map((line: { id: string; kind: string; conditional: boolean }) => {
    const entry = CARD_LINES.lines[line.id as keyof typeof CARD_LINES.lines] as { title: string; text: string; if_conditional?: string; boat_text?: string };
    const text = line.id === 'thunder' && state.boat != null ? entry.boat_text! : line.conditional && entry.if_conditional ? entry.if_conditional : entry.text;
    return { id: line.id, kind: line.kind, title: entry.title, text: text.replaceAll('{mph}', String(state.wind.mean_mph ?? 'unknown'))
      .replaceAll('{gust_mph}', String(state.wind.gust_mph ?? 'unknown')).replaceAll('{river_stop_c}', String(stopC)) };
  });
}
export function precipText(mm: number) {
  const band = bandOf(mm, ADVICE_BANDS.rain.bands.map(b => [...b]) as [string, number | null, number | null][]);
  return band === 'dry' ? 'dry' : `${band} rain`;
}
const speciesWords = (species: string[]) => species.map(s => s.replace('_', ' ')).join(' and ');
export function seasonPresentation(gate: SeasonStatus, day: { open: boolean; text: string | null }, closure: string | null | undefined) {
  const notice = jsonText<{ text?: string }>(closure)?.text;
  const closed = !gate.open || !day.open || !!notice;
  let message = !gate.open ? closedUntilText(gate.reopens) : !day.open ? day.text ?? 'Closed' : null;
  let status: SeasonStatus | 'closed' | 'migratory_only' = gate.open && !day.open ? { ...gate, open: false, reopens: null } : gate;
  let species_note: { id: string; text: string } | null = null;
  if (notice) { message = notice; status = 'closed'; }
  else if (!day.open) { /* The closed-day message wins over any open migratory season. */ }
  else if (!gate.open && gate.migratory_open.length) {
    message = CARD_LINES.notes.migratory_only_open.text.replace('{reopens}', closedUntilText(gate.reopens).replace('Closed until ', ''))
      .replace('{species}', speciesWords(gate.migratory_open));
    status = 'migratory_only';
  } else if (gate.open && gate.migratory.length) {
    species_note = { id: 'trout_only', text: CARD_LINES.notes.trout_only.text.replace('{species}', speciesWords(gate.migratory)) };
  }
  return { closed, message, status, species_note };
}