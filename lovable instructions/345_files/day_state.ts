/**
 * Classify the day once: a port of master's reference scripts/advise/day_state.py (Fable review
 * 2026-12-30, DESIGN.md 2.1-2.2), pinned by the same cases (config/day_state_cases.json,
 * __tests__/day_state.test.ts). The same file is get-venue-advice's _shared/day_state.ts (Lovable 333):
 * no imports, so it runs in Deno and in Hermes unchanged. Change the Python first, regenerate the cases,
 * then both copies.
 *
 * Every threshold comes from config/advice_bands.json, passed in as `bands`; none is written here.
 * Parity rules: every rounding is floor(x + 0.5); a missing value is null, never undefined.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Band = [string, number | null, number | null];
export type Bands = any;

export interface DayRaw {
  date?: string | null;
  wind_ms?: number | null;
  gust_ms?: number | null;
  wind_from?: string | null;
  cloud_pct?: number | null;
  air_mean_c?: number | null;
  air_max_c?: number | null;
  air_min_c?: number | null;
  air_past5_mean_c?: number | null;
  rain_mm?: number | null;
  /** The 7 days before the target, oldest first. */
  rain_7d?: number[] | null;
  thunder?: boolean | null;
  water_c?: number | null;
  water_source?: 'model' | 'reading' | null;
  water_capped?: boolean | null;
  river?: { gauge_band?: string | null; trend?: string | null; basis?: string | null; as_of?: string | null } | null;
}

export interface DayFacts {
  water_type_id?: number | null;
  boats?: boolean | number | null;
  response?: 'groundwater' | 'rain_fed' | null;
}

export interface DayLine { id: string; kind: 'stop' | 'warning' | 'safety' | 'note'; conditional: boolean }

const MPH_PER_MS = 2.23694;
const LINE_ORDER = ['river_flood', 'river_rising', 'river_high', 'river_too_warm', 'boats_off', 'thunder', 'boats_warning',
  'could_rise_fast', 'river_warm_care', 'warm_stillwater', 'mark_edge', 'no_forecast'];
const LINE_KIND: Record<string, DayLine['kind']> = {
  river_flood: 'stop', river_rising: 'warning', river_high: 'warning', river_too_warm: 'stop', boats_off: 'stop', thunder: 'safety',
  boats_warning: 'warning', could_rise_fast: 'warning', river_warm_care: 'warning', warm_stillwater: 'note',
  mark_edge: 'safety', no_forecast: 'note',
};

const round = (x: number): number => Math.floor(x + 0.5);
const nz = <T>(v: T | undefined): T | null => (v === undefined ? null : v);

export function bandOf(value: number | null | undefined, bands: Band[]): string | null {
  if (value == null) return null;
  for (const [name, lo, hi] of bands) {
    if ((lo == null || value >= lo) && (hi == null || value < hi)) return name;
  }
  return null;
}

const indexOf = (bands: Band[], name: string): number => bands.map(b => b[0]).indexOf(name);

export function dayState(raw: DayRaw, facts: DayFacts, bands: Bands): any {
  const fam = bands.family;
  const family: string | null = nz(fam.by_water_type[String(facts.water_type_id)]);
  const isRiver = family != null && fam.river.includes(family);
  const unknown: string[] = [];

  const wb = bands.wind;
  const wMs = nz(raw.wind_ms), gMs = nz(raw.gust_ms);
  let wBand = bandOf(wMs, wb.bands);
  if (wBand != null && gMs != null && gMs >= wb.gale_also_if_gust_ms) wBand = 'gale';
  if (wBand == null) unknown.push('wind');
  const wind = {
    band: wBand,
    mean_mph: wMs == null ? null : round(wMs * MPH_PER_MS),
    gust_mph: gMs == null ? null : round(gMs * MPH_PER_MS),
    from: nz(raw.wind_from),
  };

  const lBand = bandOf(raw.cloud_pct, bands.light.bands);
  if (lBand == null) unknown.push('light');
  const light = { band: lBand, cloud_pct: nz(raw.cloud_pct) };

  const ab = bands.air;
  const mean = nz(raw.air_mean_c), mx = nz(raw.air_max_c), mn = nz(raw.air_min_c), past5 = nz(raw.air_past5_mean_c);
  const aBand = bandOf(mean, ab.bands);
  if (aBand == null) unknown.push('air');
  const airFlags: string[] = [];
  if (mn != null && mn <= ab.flags.frost.min_c_le) airFlags.push('frost');
  if (mx != null && mx >= ab.flags.hot_day.max_c_ge) airFlags.push('hot_day');
  if (mean != null && past5 != null) {
    if (mean - past5 <= ab.flags.cold_snap.mean_minus_past5_le) airFlags.push('cold_snap');
    if (mean - past5 >= ab.flags.mild_spell.mean_minus_past5_ge) airFlags.push('mild_spell');
  }
  const air = { band: aBand, mean_c: mean, max_c: mx, min_c: mn, flags: airFlags };

  const rb = bands.rain;
  const mm = nz(raw.rain_mm);
  const week = nz(raw.rain_7d);
  const fullWeek = week != null && week.length === 7;
  const rBand = bandOf(mm, rb.bands);
  if (rBand == null) unknown.push('rain');
  const rainFlags: string[] = [];
  if (mm != null && fullWeek && mm + week![5] + week![6] >= rb.flags.wet_run.last3_days_mm_ge) rainFlags.push('wet_run');
  const thunder = nz(raw.thunder);
  const groundwater = facts.response === 'groundwater' || (facts.response == null && family != null && fam.groundwater.includes(family));
  const rainFed = isRiver && !groundwater;
  if (rainFed && (rBand === 'heavy' || (rBand === 'moderate' && rainFlags.includes('wet_run')) || thunder === true)) {
    rainFlags.push('rise_risk');
  }
  const rain = { band: rBand, mm, flags: rainFlags };

  const wt = bands.water_temp;
  const wc = nz(raw.water_c);
  const wtBand = bandOf(wc, wt.ladders[isRiver ? 'river_trout' : 'stillwater_trout']);
  if (wtBand == null) unknown.push('water_temp');
  const water = {
    c: wc,
    band: wtBand,
    band_salmon: isRiver ? bandOf(wc, wt.ladders.salmon) : null,
    source: wc != null ? nz(raw.water_source) : null,
    capped: wc != null ? Boolean(raw.water_capped) : false,
  };

  let river: any = null;
  if (isRiver) {
    const rv = bands.river;
    const g = raw.river ?? {};
    let gband = nz(g.gauge_band);
    const trend = g.trend || 'steady';
    let phase: string | null = null, basis = 'none';
    const validGauge = gband != null && rv.gauge_bands.includes(gband);
    if (validGauge) {
      if (groundwater && gband === 'spate') gband = rv.groundwater_cap_band;
      phase = rv.phase[gband!][trend];
      basis = g.basis || 'gauge';
    } else if (rainFed && mm != null && fullWeek) {
      const p = rv.rain_proxy;
      const recent = mm + week![6];
      const before = week![4] + week![5];
      const month = parseInt(String(raw.date ?? '0000-00').slice(5, 7) || '0', 10) || 0;
      const total = week!.reduce((a: number, b: number) => a + b, 0) + mm;
      if (recent >= p.rising_if_today_plus_yesterday_mm_ge) phase = 'rising';
      else if (before >= p.fining_down_if_two_days_before_mm_ge && recent < p.and_today_plus_yesterday_mm_lt) phase = 'fining_down';
      else if (total < p.low_clear_if_week_mm_lt && p.low_clear_months.includes(month)) phase = 'low_clear';
      basis = 'rain_proxy';
    }
    if (phase == null) unknown.push('river');
    river = {
      phase,
      gauge_band: validGauge ? gband : null,
      trend: validGauge ? trend : null,
      wade: phase ? nz(rv.wade[phase]) : null,
      basis,
      as_of: nz(g.as_of),
      response: groundwater ? 'groundwater' : 'rain_fed',
    };
  }

  let boat: string | null = null;
  const kind = family != null ? nz(fam.boats_kind[family]) : null;
  // a small stillwater usually has none: only where the record says it does (review 2027-01-01, 07-4)
  // master stores 0/1, the web service sends true/false
  const hasBoats = Number(facts.boats) === 1 || (facts.boats == null && !fam.boats_only_if_known.includes(family));
  if (kind && hasBoats && wBand != null) {
    const rule = wb.boats[kind];
    const i = indexOf(wb.bands, wBand);
    boat = i >= indexOf(wb.bands, rule.off_from) ? 'off' : i >= indexOf(wb.bands, rule.warn_from) ? 'warn' : 'ok';
  }

  const ruleBands = {
    temperature: aBand,
    wind: wBand === 'gale' ? 'strong' : wBand,
    rainfall: rBand == null ? null : rBand === 'dry' ? 'dry' : `${rBand} rain`,
    water_temp: wtBand ? nz(wt.rule_value_map[wtBand]) : null,
    light: lBand === 'bright' || lBand === 'overcast' ? lBand : null,
    river_state: river && river.phase ? nz(bands.river.rule_value_map[river.phase]) : null,
  };

  const fired: Record<string, boolean> = {};
  const condRiver = !!river && (river.basis === 'projection' || river.basis === 'rain_proxy');
  if (river && river.phase === 'spate') fired.river_flood = condRiver;
  if (river && river.phase === 'rising' && river.response === 'rain_fed') fired.river_rising = condRiver;
  // the first lift of a low or normal river, by its gauge only: a quarter of them gain 20 cm more within six hours
  // (review 2027-01-01, 04-1; Nick's rule is to warn when high OR rising). A forecast lift keeps "can rise fast".
  if (river && river.phase === 'first_lift' && river.response === 'rain_fed' && !condRiver) fired.river_rising = false;
  // any river in its top tenth, rising or falling, and a groundwater river still rising: wading is more dangerous
  // than usual, a warning and not a ban (Nick 2027-01-01)
  if (river && !('river_flood' in fired) && !('river_rising' in fired)
      && (river.gauge_band === 'high' || river.gauge_band === 'spate'
        || (river.phase === 'rising' && river.response === 'groundwater'))) fired.river_high = condRiver;
  if (isRiver && wtBand === 'hot') fired.river_too_warm = water.source !== 'reading';
  if (boat === 'off') fired.boats_off = false;
  if (thunder === true) fired.thunder = false;
  if (boat === 'warn') fired.boats_warning = false;
  if (rainFlags.includes('rise_risk') && family != null && fam.fast_rising.includes(family)
      && !('river_rising' in fired)
      && !(river && (river.phase === 'rising' || river.phase === 'spate'))) fired.could_rise_fast = true;
  if (isRiver && wtBand === 'care') fired.river_warm_care = water.source !== 'reading';
  if (!isRiver && wc != null && wc >= wt.warm_stillwater_line_from_c) fired.warm_stillwater = water.source !== 'reading';
  // "mark the edge and watch it" goes with every river day but a flood (beside the wading warnings since 2027-01-01)
  if (isRiver && !('river_flood' in fired) && !(river && river.wade === 'no')) fired.mark_edge = false;
  if (wBand == null && aBand == null && rBand == null) fired.no_forecast = false;
  const lines: DayLine[] = LINE_ORDER.filter(i => i in fired).map(i => ({ id: i, kind: LINE_KIND[i], conditional: fired[i] }));

  return {
    date: nz(raw.date), family, kind: isRiver ? 'river' : 'stillwater',
    wind, light, air, rain, water_temp: water, river, boat, rule_bands: ruleBands, lines, unknown,
  };
}
