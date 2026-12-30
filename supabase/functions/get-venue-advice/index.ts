import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { pickUsableVenue } from "../_shared/venue_visibility.ts";
import { buildReadText, buildTacticalPlan, filterFliesForMonth, planTextFiller, resolveArchetype, seasonBucket, waterKindFor } from "../_shared/advice_templates.ts";
import { dayPlan } from "../_shared/plan_engine.ts";
import { buildPlanDoc, closedUntilText, dayStatus, parseClosedDays, hasMeta, parseFacts, seasonStatus, type PlanDbRow, type SeasonStatus } from "../_shared/plan_venue.ts";
import { consumeAiQuota, AI_QUOTA_EXCEEDED_MESSAGE } from "../_shared/ai_quota.ts";
import { callAnthropic } from "../_shared/anthropic.ts";
import { buildDiaryDetail, buildPersonalRecord, diaryFactsLine } from "./diary_detail.ts";
import type { DiaryDetail, OwnCatch, OwnSession, PersonalRecord } from "./diary_detail.ts";
import { readJsonBody, badBodyResponse } from '../_shared/body.ts';
import { capString, dateInWindow, VENUE_NAME_MAX } from '../_shared/ai_input.ts';
import { normalise } from '../_shared/venue_name.ts';
import { advicePressure, classifyPressure } from './pressure.ts';
import { forecastDays, londonDate, METNO_CREDIT } from '../_shared/metno.ts';
import { getMet } from '../_shared/metno_fetch.ts';
import { hhmm, sunAnchors } from '../_shared/plan_engine.ts';
import { catalogueIndex, filterVenueFlies, rankedCatalogueFlies, type RankRow } from '../_shared/fly_lists.ts';
import { isTestLogin, resolveTestInputs, TestInputError, type TestWeather } from '../_shared/test_inputs.ts';
import { appliesInMonth } from '../_shared/rule_months.ts';
import { composeRead, selectRules } from '../_shared/read_lines.ts';
import { READ_LINES } from '../_shared/read_lines_data.ts';
import { dressFlies, type DressFly } from '../_shared/fly_dress.ts';
import { FLY_RULES } from '../_shared/fly_rules_data.ts';
import { ADVICE_BANDS } from '../_shared/advice_bands.ts';
import { buildDay, precipText, safetyLines, seasonPresentation } from './day.ts';

// 261: match advice by condition type with the master's bands. false = the pre-261 behaviour,
// exactly (the old queries, filters and cache keys). Flip this to roll 261 back.
const MATCH_V2 = true
// 262: the single advice service: venue sections, tactical plan, river readings, Claude prose.
// false = the 261 behaviour, exactly (same queries, response, prose model and cache keys).
const ADVICE_V3 = true
// 263: the advice text gets the rule bands, labelled air and water temperatures and no pressure;
// engine bands for daylight, wind direction and temperature+rain. false = the 262 behaviour, exactly.
const PROSE_FACTS_V4 = true
// 264: "did you mean" suggestions for an unknown venue (422) and saving the query when the caller
// sends save_query. false = today's behaviour, exactly (404 'Venue not found', nothing saved).
const SAVE_QUERY_V5 = true
// 306 S13: the date is checked and a name is matched exactly or by its normalised key (never as
// a pattern). false = the pre-306 checks. 314: there is no answer cache any more (every call
// builds the answer, counted per user), so this constant no longer guards a cache.
const SAFE_CACHE_V7 = true
// 309: day plans from the plan engine (`_shared/plan_engine.ts`) with the venue's facts, the season
// gate, the rules line, and tier 3 flies from fly_water_type_monthly instead of
// wt_monthly_fly_advice. false = the 262–306 behaviour.
const PLAN_ENGINE_V6 = true
// 310: the forecast (today on) comes from MET Norway through the shared cache; Open-Meteo is asked
// only for days before today. false = the pre-310 Open-Meteo forecast.
const WEATHER_METNO_V8 = true
// 311: catalogue flies in fly_month_rank order, and every fly list without flies the catalogue
// does not grade for the month or the fishery bans. false = the 309 lists.
const FLY_LISTS_V7 = true
// 333: safety-first integration follows the existing rollback switches; master files stay unchanged.
const SAFETY_FIRST_V9 = PLAN_ENGINE_V6 && ADVICE_V3 && MATCH_V2
// 336: false calls the engine without a day state and omits v2 fields (the pre-336 answer).
const PLAN_BY_DAY_V10 = true
// 340: the read of the day and the rule card come from the day state and master's READ_LINES.
// false = buildReadText and the rules sorted by effect (the pre-340 answer, without read_lines).
const READ_V11 = SAFETY_FIRST_V9
// 341: the fly list dressed for the day. false = flies_today and changed_today are [].
const FLIES_BY_DAY_V12 = SAFETY_FIRST_V9
const BUILD_DAILY_CAP = 200
// 284: what shared diaries show at the venue (`diary_detail`, the same for everyone) and
// the caller's own record there (`personal_record`, per user). Needs ADVICE_V3.
// false = the 264 response, exactly (no new reads, fields or prose line).
const DIARY_DETAIL_V6 = true
const DIARY_ON = DIARY_DETAIL_V6 && ADVICE_V3
const PROSE_SYSTEM = 'You are a concise UK fly fishing advisor. Write 2-3 short paragraphs of practical advice based on the data provided. Be specific about flies, methods, and timing. No disclaimers.' +
  (DIARY_ON ? ' When diary facts are given, say how many catches they rest on, and do not present a handful of catches as a rule.' : '')

/* ── helpers ── */
function classifyTemp(t: number) {
  if (t <= 4) return 'cold'
  if (t <= 10) return 'cool'
  if (t <= 16) return 'mild'
  if (t <= 22) return 'warm'
  return 'hot'
}
// Same bands as the master's Database/wind_units.py (daily mean, m/s). Keep them equal.
function classifyWind(ms: number) {
  if (ms < 2) return 'calm'
  if (ms < 5) return 'light'
  if (ms < 8) return 'moderate'
  return 'strong'
}
const MPH_PER_MS = 2.23694
function classifyPrecip(mm: number) {
  return SAFETY_FIRST_V9 ? precipText(mm) : legacyClassifyPrecip(mm)
}
function legacyClassifyPrecip(mm: number) {
  if (mm === 0) return 'dry'
  if (mm <= 2) return 'light rain'
  if (mm <= 8) return 'moderate rain'
  return 'heavy rain'
}

// 261: bands as on master (advice_card.py / pattern_discovery.py). Keep them equal.
function ruleTemp(t: number) {          // daily mean air, °C
  if (t < 6) return 'cold'
  if (t < 12) return 'cool'
  if (t < 16) return 'mild'
  return 'warm'
}
function ruleRain(mm: number) {         // the day's total, mm
  if (mm < 0.5) return 'dry'
  if (mm < 5) return 'light rain'
  if (mm < 15) return 'moderate rain'
  return 'heavy rain'
}
function ruleWaterTemp(c: number | null) {   // gaps between bands carry no rule
  if (c == null) return null
  if (c < 4) return 'cold water'
  if (c >= 10 && c < 16) return 'optimal water'
  if (c >= 19) return 'hot water'
  return null
}
function ruleLight(cloudPct: number | null) {
  if (cloudPct == null) return null
  if (cloudPct < 25) return 'bright'
  if (cloudPct >= 75) return 'overcast'
  return null
}
// Water temperature: weighted mean of the last 5 days' air (up to today) and the target day,
// clipped per water type. [past weight, min °C, max °C]; master's _river_advice_engine.py.
const WATER_TEMP_MODEL: Record<number, [number, number, number]> = {
  1: [0.55, 4, 22], 2: [0.70, 5, 22], 3: [0.50, 3, 20], 4: [0.60, 7, 16],
  5: [0.45, 3, 22], 6: [0.55, 5, 17], 7: [0.65, 4, 18],
}
const RIVER_TYPES = new Set([3, 4, 5, 6])
function riverState(precip: number[], month: number) {
  // precip: the 7 days before the target, oldest first, then the target day (8 values).
  const today = precip[7] ?? 0
  const hist = precip.slice(0, 7)
  const recent = today + (hist[6] ?? 0)
  const before = (hist[4] ?? 0) + (hist[5] ?? 0)
  if (recent >= 15) return 'river high'
  if (before >= 10 && recent < 3) return 'river falling'
  const week = hist.reduce((a, b) => a + b, 0) + today
  if (week < 5 && month >= 6 && month <= 9) return 'river low'
  return null
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
// 263: as analysis/pattern_discovery.py compute_daylight_hours + DAYLIGHT_BANDS. Keep them equal.
function daylightHours(date: string, lat: number): number {
  const d = new Date(date + 'T12:00:00Z')
  const doy = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000)
  const decl = (23.45 * Math.sin((360 / 365 * (doy - 81)) * Math.PI / 180)) * Math.PI / 180
  const cosHa = -Math.tan(lat * Math.PI / 180) * Math.tan(decl)
  if (cosHa < -1) return 24
  if (cosHa > 1) return 0
  return Math.round(2 * Math.acos(cosHa) * 24 / (2 * Math.PI) * 100) / 100
}
function daylightBand(h: number) {        // low <= h < high
  if (h < 9) return 'Short'
  if (h < 12) return 'Medium'
  if (h < 15) return 'Long'
  return 'Very long'
}
// 263: as pattern_discovery._wind_dir_sector (8 sectors).
function windDirSector(deg: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.floor((deg + 22.5) / 45) % 8]
}

function tomorrow(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

/* ── Open-Meteo weather fetch (pre-310; still the whole answer for a date before today) ── */
async function fetchWeatherOpenMeteo(lat: number, lon: number, date: string) {
  // 261: with MATCH_V2 the request starts 7 days before the target and adds cloud cover.
  const startDate = MATCH_V2
    ? new Date(new Date(date + 'T12:00:00Z').getTime() - 7 * 86400000).toISOString().slice(0, 10)
    : date
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_speed_10m_mean,pressure_msl_mean,sunrise,sunset${MATCH_V2 ? ',cloud_cover_mean' : ''}${ADVICE_V3 ? ',wind_direction_10m_dominant' : ''}&timezone=Europe/London&start_date=${startDate}&end_date=${date}&wind_speed_unit=ms`
  const res = await fetch(url)
  if (!res.ok) return null
  const j = await res.json()
  const d = j.daily
  if (!d || !d.temperature_2m_max?.length) return null

  // 261: the target day is the last entry when the past week is fetched; [0] otherwise.
  const i = MATCH_V2 ? d.time.length - 1 : 0
  const avgTemp = (d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2
  const windMeanMs = d.wind_speed_10m_mean?.[i] ?? null
  const windMaxMs = d.wind_speed_10m_max?.[i] ?? null
  const pressHpa = d.pressure_msl_mean[i]
  const precipMm = d.precipitation_sum[i]

  const base = {
    date,
    temp_max_c: d.temperature_2m_max[i],
    temp_min_c: d.temperature_2m_min[i],
    temp_avg_c: Math.round(avgTemp * 10) / 10,
    wind_mean_ms: windMeanMs == null ? null : Math.round(windMeanMs * 10) / 10,
    wind_max_ms: windMaxMs == null ? null : Math.round(windMaxMs * 10) / 10,
    pressure_hpa: Math.round(pressHpa),
    precip_mm: precipMm,
    sunrise: d.sunrise?.[i] ?? null,
    sunset: d.sunset?.[i] ?? null,
    // 262: the target day's dominant wind direction, degrees
    ...(ADVICE_V3 ? { wind_direction_deg: (d.wind_direction_10m_dominant?.[i] ?? null) as number | null } : {}),
    bands: {
      temp: classifyTemp(avgTemp),
      wind: windMeanMs == null ? null : classifyWind(windMeanMs),
      pressure: classifyPressure(pressHpa),
      precip: classifyPrecip(precipMm),
    },
  }
  // Typed as the 261 shape so the handler reads one type; with MATCH_V2 false the extra fields
  // are absent and nothing reads them.
  type WeatherV2 = typeof base & {
    cloud_cover_pct: number | null, past_air_mean_c: number | null,
    precip_series: number[], target_air_mean_c: number,
  }
  if (!MATCH_V2) return base as WeatherV2

    // 261
    const n = d.time.length - 1
    const londonToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
    const airMeans = ADVICE_V3
      // 262: skip a day unless both temperatures are numbers (null + null = 0 passed the old filter)
      ? d.time
      .map((t: string, i: number) => ({ t, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i] }))
      .filter((x: { hi: unknown, lo: unknown }) => typeof x.hi === 'number' && typeof x.lo === 'number')
      .map((x: { t: string, hi: number, lo: number }) => ({ t: x.t, v: (x.hi + x.lo) / 2 }))
      : d.time.map((t: string, i: number) => ({ t, v: (d.temperature_2m_max[i] + d.temperature_2m_min[i]) / 2 }))
      .filter((x: { t: string, v: number }) => Number.isFinite(x.v))
    const past = airMeans.filter((x: { t: string }) => x.t <= londonToday).slice(-5)
    const pastMean = past.length ? past.reduce((a: number, x: { v: number }) => a + x.v, 0) / past.length : null
    const targetMean = avgTemp
    const cloudPct = d.cloud_cover_mean?.[n] ?? null
    const precipSeries = d.precipitation_sum.map((x: number | null) => x ?? 0)

  const v2: WeatherV2 = {
    ...base,
      cloud_cover_pct: cloudPct,
      past_air_mean_c: pastMean == null ? null : Math.round(pastMean * 10) / 10,
      precip_series: precipSeries,
      target_air_mean_c: targetMean,
  }
  return v2
}

/* ── 310: MET Norway forecast (today on), Open-Meteo only for the days before today ── */
type Weather = NonNullable<Awaited<ReturnType<typeof fetchWeatherOpenMeteo>>>
// deno-lint-ignore no-explicit-any
async function fetchWeather(sb: any, lat: number, lon: number, date: string): Promise<Weather | null> {
  if (!WEATHER_METNO_V8) return fetchWeatherOpenMeteo(lat, lon, date)
  const londonToday = londonDate(new Date().toISOString())
  // OPEN_METEO_PAST: until ERA5 (January)
  if (date < londonToday) return fetchWeatherOpenMeteo(lat, lon, date)

  const met = await getMet(sb, lat, lon)
  if (!met) return null
  const days = forecastDays(met.raw, londonToday)
  // A date past MET's last day has no weather: never invented.
  const day = days.find((d) => d.date === date)
  if (!day || day.temp_max_c == null || day.temp_min_c == null || day.pressure_msl_hpa == null) return null

  // The week before the target, for the pressure trend, river state and past air means (MATCH_V2).
  const dayMs = 86400000
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const start = iso(Date.parse(date + 'T12:00:00Z') - 7 * dayMs)
  const yesterday = iso(Date.parse(londonToday + 'T12:00:00Z') - dayMs)
  let past: Array<{ t: string, hi: number | null, lo: number | null, precip: number | null }> = []
  if (MATCH_V2 && start <= yesterday) {
    // OPEN_METEO_PAST: until ERA5 (January)
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe/London&start_date=${start}&end_date=${yesterday}`
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
      if (!res.ok) console.error('Open-Meteo past days: HTTP', res.status)
      else {
        const d = (await res.json())?.daily
        past = (d?.time ?? []).map((t: string, i: number) => ({
          t, hi: d.temperature_2m_max?.[i] ?? null, lo: d.temperature_2m_min?.[i] ?? null, precip: d.precipitation_sum?.[i] ?? null,
        }))
      }
    } catch (e) {
      console.error('Open-Meteo past days failed', String(e))
    }
  }
  const ahead = days.filter((d) => d.date <= date)   // today .. the target day

  const avgTemp = (day.temp_max_c + day.temp_min_c) / 2
  const windMeanMs = day.wind_mean_ms
  const windMaxMs = day.wind_max_ms
  // 314: sea-level pressure, the figure forecasts and barometers quote.
  const pressHpa = advicePressure(day)!.pressure_hpa
  const sun = sunAnchors(lat, lon, date)
  const airMeans = [
    ...past.filter((x) => typeof x.hi === 'number' && typeof x.lo === 'number')
      .map((x) => ({ t: x.t, v: ((x.hi as number) + (x.lo as number)) / 2 })),
    ...ahead.filter((d) => d.temp_max_c != null && d.temp_min_c != null)
      .map((d) => ({ t: d.date, v: ((d.temp_max_c as number) + (d.temp_min_c as number)) / 2 })),
  ].filter((x) => x.t <= londonToday).slice(-5)
  const pastMean = airMeans.length ? airMeans.reduce((a, x) => a + x.v, 0) / airMeans.length : null

  const w = {
    date,
    temp_max_c: day.temp_max_c,
    temp_min_c: day.temp_min_c,
    temp_avg_c: Math.round(avgTemp * 10) / 10,
    wind_mean_ms: windMeanMs == null ? null : Math.round(windMeanMs * 10) / 10,
    wind_max_ms: windMaxMs == null ? null : Math.round(windMaxMs * 10) / 10,
    pressure_hpa: pressHpa,
    precip_mm: day.precip_mm,
    // 310: from the plan engine's own sun times (the London clock), in Open-Meteo's format
    sunrise: `${date}T${hhmm(sun.sunrise)}`,
    sunset: `${date}T${hhmm(sun.sunset)}`,
    ...(ADVICE_V3 ? { wind_direction_deg: day.wind_direction_deg } : {}),
    bands: {
      temp: classifyTemp(avgTemp),
      wind: windMeanMs == null ? null : classifyWind(windMeanMs),
      pressure: classifyPressure(pressHpa),
      precip: classifyPrecip(day.precip_mm),
    },
    cloud_cover_pct: day.cloud_pct,
    past_air_mean_c: pastMean == null ? null : Math.round(pastMean * 10) / 10,
    precip_series: [...past.map((x) => x.precip ?? 0), ...ahead.map((d) => d.precip_mm)],
    target_air_mean_c: avgTemp,
  }
  return w as Weather
}

// 330: same weather shape and classifiers as the real forecast, without any fetch.
function weatherFromTest(input: TestWeather, lat: number, lon: number, date: string): Weather {
  const avg = (input.temp_max_c + input.temp_min_c) / 2
  const sun = sunAnchors(lat, lon, date)
  const pressure = advicePressure({ pressure_msl_hpa: input.pressure_hpa })!
  return {
    date, temp_max_c: input.temp_max_c, temp_min_c: input.temp_min_c,
    temp_avg_c: Math.round(avg * 10) / 10,
    wind_mean_ms: Math.round(input.wind_mean_ms * 10) / 10,
    wind_max_ms: Math.round(input.wind_max_ms * 10) / 10,
    pressure_hpa: pressure.pressure_hpa, precip_mm: input.precip_mm,
    sunrise: `${date}T${hhmm(sun.sunrise)}`, sunset: `${date}T${hhmm(sun.sunset)}`,
    ...(ADVICE_V3 ? { wind_direction_deg: input.wind_direction_deg ?? null } : {}),
    bands: { temp: classifyTemp(avg), wind: classifyWind(input.wind_mean_ms), pressure: pressure.band, precip: classifyPrecip(input.precip_mm) },
    cloud_cover_pct: input.cloud_cover_pct ?? null,
    past_air_mean_c: input.past_air_mean_c ?? avg,
    precip_series: input.precip_series ?? [input.precip_mm], target_air_mean_c: avg,
  }
}

/* ── 311: the catalogue's names and aliases, read once per instance (it changes weekly at most) ── */
// 341: with each fly's kind, hook range and weights, by catalogue name.
interface Catalogue { names: Map<string, string>; details: Map<string, DressFly> }
let catalogueCache: Catalogue | null = null
// deno-lint-ignore no-explicit-any
async function loadCatalogue(sb: any): Promise<Catalogue> {
  if (catalogueCache) return catalogueCache
  const { data, error } = await sb.from('flies').select('name, aliases, category, sub_category, hook_size_min, hook_size_max, weights')
  if (error) { console.error('flies read failed:', error.message); return { names: new Map(), details: new Map() } }
  const strings = (v: unknown) => Array.isArray(v) ? v.filter((a): a is string => typeof a === 'string') : []
  const rows = (data ?? []) as Array<Omit<DressFly, 'weights'> & { aliases: unknown, weights: unknown }>
  catalogueCache = {
    names: catalogueIndex(rows.map((f) => ({ name: f.name, aliases: strings(f.aliases) }))),
    details: new Map(rows.map((f) => [f.name, {
      name: f.name, category: f.category, sub_category: f.sub_category,
      hook_size_min: f.hook_size_min, hook_size_max: f.hook_size_max, weights: strings(f.weights),
    }])),
  }
  return catalogueCache
}

/** 341: a fly's catalogue row by name or alias, matched the way fly_lists.ts matches one. */
function catalogueFly(c: Catalogue, name: string): DressFly | undefined {
  const k = name.toLowerCase().replace(/['’]/g, '').replace(/\s+/g, ' ').trim()
  const canon = c.names.get(k) ?? c.names.get(k.replace(/s$/, ''))
  return canon === undefined ? undefined : c.details.get(canon)
}

/** 342: "12:07 - 18:35\nDay" -> "Day": the plan label's last line without its time range. */
function planRowName(label: string): string {
  return (label.trim().split('\n').pop() ?? '').replace(/^\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\s*/, '').trim()
}

/* ── Main handler ── */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  const headers = { ...corsHeaders, 'Content-Type': 'application/json' }

  try {
    // Per prompt 190: require authenticated user
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;

    const sb = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    )

    const body = await readJsonBody(req)
    const testCaller = await isTestLogin(sb, auth.user.id)
    const testInputs = await resolveTestInputs(sb, auth.user.id, body, testCaller)
    const venueId = body.venue_id as string | undefined
    const venueName = body.venue_name as string | undefined
    const date = testInputs?.test_date ?? ((body.date as string) || tomorrow())
    if (SAFE_CACHE_V7) {
      if ((venueId != null && (typeof venueId !== 'string' || venueId.length > 64)) ||
          (venueName != null && (typeof venueName !== 'string' || venueName.length > VENUE_NAME_MAX))) {
        return new Response(JSON.stringify({ error: 'venue_id or venue_name too long' }), { status: 400, headers })
      }
      // yesterday to today + 16 days: the range the weather service can answer
      if (!testInputs?.test_date && !dateInWindow(date, new Date(), 1, 16)) {
        return new Response(JSON.stringify({ error: 'date must be YYYY-MM-DD, from yesterday to 16 days ahead' }), { status: 400, headers })
      }
    }
    const includeProse = !testInputs && body.include_prose !== false
    const premium = body.premium === true
    const saveQuery = !testInputs && SAVE_QUERY_V5 && body.save_query === true

    // 264: the response for this caller. With save_query, one `queries` row per ask, holding the
    // whole answer; its id goes on this response only.
    // deno-lint-ignore no-explicit-any
    const respond = async (built: any) => {
      // 284: the caller's own record is added here, to a copy.
      let structured = built
      if (DIARY_ON) {
        let personal: PersonalRecord | null = null
        try {
          personal = await readPersonalRecord(built)
        } catch (e) {
          console.error('personal_record failed (advice still returned):', e)
        }
        structured = { ...built, personal_record: personal }
        const { data: sharing, error: sharingError } = await sb.from('user_preferences')
          .select('share_diary_for_advice').eq('user_id', auth.user.id).maybeSingle()
        if (sharingError) console.error('diary sharing read failed (advice still returned):', sharingError)
        else if (sharing?.share_diary_for_advice === false && structured.diary_detail != null) {
          structured = { ...structured, diary_detail: { ...structured.diary_detail, points: [], points_hidden: 'objected' } }
        }
      }
      if (testInputs) structured = { ...structured, test_inputs: {
        source: testInputs.source, label: testInputs.label, date,
        weather: !!testInputs.test_weather, river: !!testInputs.test_river,
      } }
      if (!saveQuery) return new Response(JSON.stringify(structured), { headers })
      let queryId: string | null = null
      try {
        const { data: qRow, error: qErr } = await sb.from('queries').insert({
          user_id: auth.user.id,
          venue: structured.venue?.name,
          query_date: structured.date,
          advice_text: structured.prose ?? structured.read_text ?? '',
          weather_data: structured.weather,
          advice_json: structured,
        }).select('id').single()
        if (qErr) throw qErr
        queryId = qRow?.id ?? null
      } catch (e) {
        console.error('Failed to save query (advice still returned):', e)
      }
      return new Response(JSON.stringify(queryId ? { ...structured, query_id: queryId } : structured), { headers })
    }

    // 284: the caller's own diary sessions and catches at the venue. Filtered by the signed-in
    // user (never a body value); an opted-out user is included, because it is shown only to them.
    // deno-lint-ignore no-explicit-any
    const readPersonalRecord = async (structured: any): Promise<PersonalRecord | null> => {
      const vid = structured?.venue?.venue_id as string | undefined
      if (!vid) return null
      const { data: sessions, error: sErr } = await sb.from('fishing_sessions')
        .select('id, session_date, duration_minutes')
        .eq('user_id', auth.user.id).eq('venue_id', vid).eq('source', 'diary').limit(2000)
      if (sErr) throw sErr
      const own = (sessions ?? []) as OwnSession[]
      if (!own.length) return null
      const catches: OwnCatch[] = []
      for (let i = 0; i < own.length; i += 100) {
        const { data: ev, error: eErr } = await sb.from('session_events')
          .select('session_id, event_type, fly_pattern, depth_zone, retrieve, line_type, event_time')
          .in('session_id', own.slice(i, i + 100).map((s) => s.id)).eq('event_type', 'catch').limit(5000)
        if (eErr) throw eErr
        catches.push(...((ev ?? []) as OwnCatch[]))
      }
      const adviceMonth = new Date(structured.date).getMonth() + 1
      return buildPersonalRecord(own, catches, adviceMonth, (structured.diary_detail ?? null) as DiaryDetail | null)
    }

    if (!venueId && !venueName) {
      return new Response(JSON.stringify({ error: 'venue_id or venue_name required' }), { status: 400, headers })
    }

    /* ── resolve venue ── */
    let venueQuery = sb.from('venues_new').select('*')
    if (venueId) venueQuery = venueQuery.eq('venue_id', venueId)
    else if (SAFE_CACHE_V7) venueQuery = venueQuery.eq('name', venueName!.trim())
    else venueQuery = venueQuery.ilike('name', venueName!)
    // 296: a listed venue, or a provisional one this angler asked for; anything else is "not found".
    let { data: venueRows } = await venueQuery.limit(10)
    if (SAFE_CACHE_V7 && !venueId && !(venueRows ?? []).length) {
      // 306: no exact name; try the normalised name key (confirmed aliases), never a pattern.
      const key = normalise(venueName)
      if (key) {
        const { data: aliasRows, error: aliasErr } = await sb.from('venue_aliases')
          .select('venue_id').eq('status', 'confirmed').eq('alias_norm', key).limit(10)
        if (aliasErr) console.error('venue_aliases lookup failed', aliasErr.message)
        const ids = [...new Set((aliasRows ?? []).map((r: { venue_id: string }) => r.venue_id))]
        if (ids.length) {
          const { data: byAlias } = await sb.from('venues_new').select('*').in('venue_id', ids).limit(10)
          venueRows = byAlias
        }
      }
    }
    const venue = await pickUsableVenue(sb, venueRows, auth.user.id)

    if (!venue) {
      if (!SAVE_QUERY_V5) {
        return new Response(JSON.stringify({ error: 'Venue not found' }), { status: 404, headers })
      }
      // 264: the same RPC and the same 422 shape as get-ai-advice-v2, so the PWA's "did you mean"
      // works unchanged.
      const submitted = String(venueName || venueId).slice(0, VENUE_NAME_MAX)
      let suggestions: { venue_id: string, name: string }[] = []
      try {
        const { data: matches, error: rpcErr } = await sb.rpc('suggest_venues', { q: submitted.trim(), lim: 5 })
        if (rpcErr) throw rpcErr
        suggestions = ((matches ?? []) as { venue_id: string, name: string }[])
          .slice(0, 5).map((m) => ({ venue_id: m.venue_id, name: m.name }))
      } catch (e) {
        console.error('suggest_venues failed', e)
      }
      return new Response(JSON.stringify({
        error: 'venue_not_found',
        message: "We couldn't find that venue. Pick one from search, or choose Home (River) / Home (Stillwater) for archetype advice.",
        submitted,
        suggestions,
      }), { status: 422, headers })
    }

    // 314: no answer cache. Every call builds the answer, so every call is counted per user.
    if (!(await consumeAiQuota(sb, auth.user.id, testCaller ? 'get-venue-advice-test' : 'get-venue-advice-build', testCaller ? 20000 : BUILD_DAILY_CAP))) {
      return new Response(JSON.stringify({ error: AI_QUOTA_EXCEEDED_MESSAGE }), { status: 429, headers })
    }

    const waterTypeId = venue.water_type_id
    const month = new Date(date).getMonth() + 1

    /* ── parallel data fetch ── */
    const [weatherResult, confidenceResult, weatherEffectsResult, flyCondResult, seasonalFliesResult, hatchResult, condAdviceResult, wtFliesResult, sliceResult, riverResult, catchPointsResult, depthRetrieveResult, catchTimesResult, factsResult, rankResult, catalogueResult] = await Promise.all([
      // weather
      testInputs?.test_weather
        ? Promise.resolve(weatherFromTest(testInputs.test_weather, venue.latitude ?? 0, venue.longitude ?? 0, date))
        : (venue.latitude && venue.longitude) ? fetchWeather(sb, venue.latitude, venue.longitude, date) : Promise.resolve(null),
      // confidence
      sb.from('report_advice_confidence').select('*').eq('venue_name', venue.name).maybeSingle(),
      // weather effects
      MATCH_V2
        // 261: this water type's and every-water-type rows, this month's or all-year
        ? sb.from('pattern_weather_effects').select('*')
            .or(`water_type_id.eq.${waterTypeId},water_type_id.is.null`)
            .or(`month.eq.${month},month.is.null`)
            .order('confidence', { ascending: false }).limit(200)
        : sb.from('pattern_weather_effects').select('*').eq('water_type_id', waterTypeId).order('confidence', { ascending: false }).limit(20),
      // fly conditions
      MATCH_V2
        // 261: the same
        ? sb.from('pattern_fly_conditions').select('*')
            .or(`water_type_id.eq.${waterTypeId},water_type_id.is.null`)
            .or(`month.eq.${month},month.is.null`)
            .order('confidence', { ascending: false }).limit(200)
        : sb.from('pattern_fly_conditions').select('*').eq('water_type_id', waterTypeId).order('confidence', { ascending: false }).limit(30),
      // seasonal fly rankings (venue-specific)
      sb.from('report_seasonal_fly_rankings').select('*').eq('venue_name', venue.name).eq('month', month).order('rank', { ascending: true }).limit(10),
      // hatches
      sb.from('pattern_hatch_weather').select('*').eq('water_type_id', waterTypeId).eq('month', month).order('confidence', { ascending: false }).limit(5),
      // condition advice
      sb.from('wt_condition_advice').select('*').eq('water_type_id', waterTypeId).limit(200),
      // water-type monthly flies
      PLAN_ENGINE_V6
        // 309: the catalogue's own month table; 'main' sorts before 'secondary'
        ? sb.from('fly_water_type_monthly').select('pattern_name, suitability')
            .eq('water_type_id', waterTypeId).eq('month', month).in('suitability', ['main', 'secondary'])
            .order('suitability', { ascending: true }).order('pattern_name', { ascending: true }).limit(10)
            .then((r) => ({ ...r, data: (r.data ?? []).map((f) => ({ fly_name: f.pattern_name as string, fly_style: null as string | null, confidence: null as number | null })) }))
        : sb.from('wt_monthly_fly_advice').select('*').eq('water_type_id', waterTypeId).eq('month', month).order('rank', { ascending: true }).limit(10),
      // 262: the venue's advice sections (projected on master from its slice)
      ADVICE_V3
        ? sb.from('venue_slices').select('advice, slice_built_at').eq('venue_id', venue.venue_id).maybeSingle()
        : Promise.resolve(null),
      // 262: river readings from get-river-conditions itself (one implementation, not a copy)
      (ADVICE_V3 && RIVER_TYPES.has(waterTypeId) && venue.latitude && venue.longitude)
        ? fetch(`${requireEnv('SUPABASE_URL')}/functions/v1/get-river-conditions`, {
            method: 'POST',
            headers: {
              'Authorization': req.headers.get('Authorization') ?? '',
              'apikey': requireEnv('SUPABASE_ANON_KEY'),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ venue_name: venue.name, venue_id: venue.venue_id, lat: venue.latitude, lon: venue.longitude, date, ...(testInputs ? { test_date: testInputs.test_date, test_river: testInputs.test_river } : {}) }),
            signal: AbortSignal.timeout(20000),
          }).then((r) => {
            if (!r.ok) console.error('river fetch failed: HTTP', r.status)
            return r.ok ? r.json() : null
          }).catch((e) => { console.error('river fetch failed', e); return { failed: true } })
        : Promise.resolve(null),
      // 284: shared diary detail (built on master; no angler, session or event in any of them)
      DIARY_ON
        ? sb.from('venue_catch_points')
            .select('latitude, longitude, month, year, species, fly_name, fly_size, method, depth_zone, retrieve, line_type')
            .eq('venue_id', venue.venue_id).limit(2000)
        : Promise.resolve(null),
      DIARY_ON
        ? sb.from('venue_depth_retrieve').select('depth_zone, retrieve, line_type, n_catches, n_sessions')
            .eq('venue_id', venue.venue_id).eq('month', month)
            .order('n_catches', { ascending: false }).limit(20)
        : Promise.resolve(null),
      DIARY_ON
        ? sb.from('venue_catch_times').select('hour_local, n_catches')
            .eq('venue_id', venue.venue_id).eq('month', month).limit(24)
        : Promise.resolve(null),
      // 309: the venue's plan facts (hours, seasons, species, rules), derived on master
      (PLAN_ENGINE_V6 && ADVICE_V3)
        ? sb.from('venue_plan_facts').select('*').eq('venue_id', venue.venue_id).maybeSingle()
        : Promise.resolve(null),
      // 311: this water type and month's catalogue order, and the catalogue's names
      FLY_LISTS_V7
        ? sb.from('fly_month_rank').select('pattern_name, rank, ban_classes')
            .eq('water_type_id', waterTypeId).eq('month', month).order('rank').limit(400)
        : Promise.resolve(null),
      FLY_LISTS_V7 ? loadCatalogue(sb) : Promise.resolve({ names: new Map<string, string>(), details: new Map<string, DressFly>() }),
    ])

    const weather = weatherResult
    const catalogue = catalogueResult.names

    const facts = parseFacts(PLAN_ENGINE_V6 ? factsResult?.data : null, venue)
    let waterTempC: number | null = null
    let waterCapped = false
    if (MATCH_V2 && weather) {
      const [w, lo, hi] = WATER_TEMP_MODEL[waterTypeId] ?? [0.45, 0, 25]
      if (weather.past_air_mean_c != null && weather.target_air_mean_c != null) {
        const est = weather.past_air_mean_c * w + weather.target_air_mean_c * (1 - w)
        waterCapped = est < lo || est > hi
        waterTempC = Math.round(Math.max(lo, Math.min(est, hi)) * 10) / 10
      }
    }
    // 333: after both answers are in, classify once, before any rule or plan row.
    const day_state = buildDay(date, londonDate(new Date().toISOString()), weather, waterTempC,
      waterCapped, riverResult?.river_conditions ?? null, waterTypeId, facts.boats, factsResult?.data?.response ?? null)
    const stopLine = SAFETY_FIRST_V9 ? day_state.lines.find((l: { id: string }) =>
      l.id === 'river_flood' || l.id === 'river_too_warm') : null
    const boatOff = SAFETY_FIRST_V9 && day_state.lines.some((l: { id: string }) => l.id === 'boats_off')
    // 261: the day's band for each condition. Legacy helpers are only the documented rollback.
    const ruleBands: Record<string, string | null> | null = SAFETY_FIRST_V9 ? day_state.rule_bands
      : MATCH_V2 && weather ? {
        temperature: ruleTemp(weather.temp_avg_c),
        wind: weather.wind_mean_ms == null ? null : classifyWind(weather.wind_mean_ms),
        rainfall: ruleRain(weather.precip_mm), water_temp: ruleWaterTemp(waterTempC),
        light: ruleLight(weather.cloud_cover_pct),
        river_state: RIVER_TYPES.has(waterTypeId) ? riverState(weather.precip_series, month) : null,
      } : null

    // 261: engine rows carry the variable name and capitalised bands (pattern_discovery.py).
    const engineBands: Record<string, string | null> = (MATCH_V2 && ruleBands) ? {
      temp_band: ruleBands.temperature ? cap(ruleBands.temperature) : null,
      wind_band: ruleBands.wind ? cap(ruleBands.wind) : null,
      rain_band: ruleBands.rainfall ? cap(ruleBands.rainfall.replace(' rain', '')) : null,
      temp_wind: ruleBands.temperature && ruleBands.wind ? `${cap(ruleBands.temperature!)}+${cap(ruleBands.wind)}` : null,
      season: ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer',
               'Autumn', 'Autumn', 'Autumn', 'Winter'][month - 1],
      day_type: [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()) ? 'Weekend' : 'Weekday',
      ...(PROSE_FACTS_V4 ? {
      // 263
      daylight_band: venue.latitude != null ? daylightBand(daylightHours(date, venue.latitude)) : null,
      wind_dir_sector: weather?.wind_direction_deg != null ? windDirSector(weather.wind_direction_deg) : null,
      temp_rain: ruleBands.temperature && ruleBands.rainfall ? `${cap(ruleBands.temperature)}+${cap(ruleBands.rainfall.replace(' rain', ''))}` : null,
      } : {}),
    } : {}
    const engineMatch = (variable: string, value: string | null) =>
      value != null && engineBands[variable] != null &&
      engineBands[variable]!.toLowerCase() === value.toLowerCase()
    // A venue's own water type first, then the all-water rows, each by confidence.
    const ownFirst = (a: { water_type_id: number | null }, b: { water_type_id: number | null }) =>
      (a.water_type_id == null ? 1 : 0) - (b.water_type_id == null ? 1 : 0)
    const confidence = confidenceResult.data
    const weatherEffects = weatherEffectsResult.data ?? []
    const flyConditions = flyCondResult.data ?? []
    const seasonalFlies = seasonalFliesResult.data ?? []
    // 322: the venue's slice already holds this month's hatches, filtered for this water
    // (hatch_venue_rules); the water-type rows are kept only where the venue's list names them.
    const sliceMonthHatches = (sliceResult?.data?.advice?.m?.[String(month).padStart(2, '0')]?.h ?? []) as Array<{ sp?: string }>
    const venueHatchNames = new Set(sliceMonthHatches.map((h) => String(h.sp ?? '').toLowerCase()).filter(Boolean))
    const hatches = (hatchResult.data ?? []).filter((h) =>
      venueHatchNames.size === 0 || venueHatchNames.has(String(h.species_name ?? '').toLowerCase()))
    // 322: seasonal rules (months), one row per condition value in any month
    const condAdvice = (condAdviceResult.data ?? []).filter((a) => appliesInMonth(a.months, month))
    // 311: no rank rows for the cell (table empty, or a water type without them) = today's lists.
    if (rankResult?.error) console.error('fly_month_rank read failed', rankResult.error)
    const rankRows = (FLY_LISTS_V7 ? (rankResult?.data ?? []) : []) as RankRow[]
    const useRank = rankRows.length > 0
    // the fishery's bans; null = unknown, so nothing is struck
    const flyBans = (PLAN_ENGINE_V6 && useRank) ? parseFacts(factsResult?.data, venue).method_bans : null
    const wtFlies = useRank
      ? rankedCatalogueFlies(rankRows, flyBans, 10).map((n) => ({ fly_name: n, fly_style: null as string | null, confidence: null as number | null }))
      : (wtFliesResult.data ?? [])

    /* ── determine confidence tier ── */
    let confidenceTier: string
    if (seasonalFlies.length >= 3 && confidence) {
      confidenceTier = 'venue-specific'
    } else if (wtFlies.length >= 3 && (sliceResult?.data?.advice?.n ?? 0) >= 1) {
      confidenceTier = 'venue-blended'
    } else {
      confidenceTier = 'generic'
    }

    /* ── build fly recommendations (tiered priority) ── */
    interface FlyRec {
      fly_name: string
      rank: number
      source: string
      confidence?: number | null
      style?: string | null
    }
    const flyRecs: FlyRec[] = []
    const seen = new Set<string>()

    // Tier 1: venue-specific seasonal
    for (const f of seasonalFlies) {
      const k = f.fly_name.toLowerCase()
      if (!seen.has(k)) {
        seen.add(k)
        flyRecs.push({ fly_name: f.fly_name, rank: flyRecs.length + 1, source: 'venue-seasonal' })
      }
    }

    // Tier 2: condition-matched flies (if we have weather)
    if (weather) {
      const matchedCondFlies = (MATCH_V2 && ruleBands)
        // 261: by condition type and value; own water type first, then all-water rows
        ? flyConditions.filter((f) => engineMatch(f.condition_type, f.condition_value)).sort(ownFirst)
        : flyConditions.filter((f) => {
        const cv = f.condition_value?.toLowerCase()
        return (
          cv === weather.bands.temp ||
          cv === weather.bands.wind ||
          cv === weather.bands.pressure ||
          cv === weather.bands.precip
        )
      })
      for (const f of matchedCondFlies) {
        const k = f.fly_name.toLowerCase()
        if (!seen.has(k)) {
          seen.add(k)
          flyRecs.push({ fly_name: f.fly_name, rank: flyRecs.length + 1, source: 'condition-matched', confidence: f.confidence })
        }
      }
    }

    // Tier 3: water-type monthly
    for (const f of wtFlies) {
      const k = f.fly_name.toLowerCase()
      if (!seen.has(k)) {
        seen.add(k)
        flyRecs.push({ fly_name: f.fly_name, rank: flyRecs.length + 1, source: 'water-type-monthly', style: f.fly_style, confidence: f.confidence })
      }
    }

    // 311: every tier through the month's grades and the fishery's bans; one spelling per fly.
    if (useRank) {
      const kept = filterVenueFlies(flyRecs.map((r) => ({ ...r, n: r.fly_name })), rankRows, catalogue, flyBans, 12)
      flyRecs.splice(0, flyRecs.length, ...kept.map(({ n: _n, ...r }, i) => ({ ...r, rank: i + 1 })))
    }

    /* ── filter relevant weather effects ── */
    let relevantEffects = weather ? weatherEffects : []
    if (MATCH_V2 && ruleBands) {
      // 261: by variable and value; interaction rows only for temp_wind
      relevantEffects = weatherEffects.filter((e) =>
        engineMatch(e.variable, e.condition_value) &&
        (e.is_interaction !== true || e.variable === 'temp_wind' || (PROSE_FACTS_V4 && e.variable === 'temp_rain'))
      ).sort(ownFirst)
    } else if (weather) {
      relevantEffects = weatherEffects.filter((e) => {
        const cv = e.condition_value?.toLowerCase()
        return (
          cv === weather.bands.temp ||
          cv === weather.bands.wind ||
          cv === weather.bands.pressure ||
          cv === weather.bands.precip
        )
      })
    }

    /* ── condition advice matching ── */
    let relevantCondAdvice = weather ? condAdvice : []
    if (READ_V11) {
      // 340: one rule per condition, chosen by class
      relevantCondAdvice = selectRules(condAdvice, day_state.rule_bands, READ_LINES, 4)
    } else if (MATCH_V2 && ruleBands) {
      // 261: by condition type and value, then by how far the rule moves the odds
      const rb = ruleBands
      relevantCondAdvice = condAdvice.filter((a) =>
        rb[a.condition_type] != null && rb[a.condition_type] === a.condition_value?.toLowerCase()
      )
      relevantCondAdvice.sort((a, b) =>
        (b.condition_value === 'hot water' ? 1 : 0) - (a.condition_value === 'hot water' ? 1 : 0) ||
        Math.abs((b.catch_modifier ?? 1) - 1) - Math.abs((a.catch_modifier ?? 1) - 1))
    } else if (weather) {
      relevantCondAdvice = condAdvice.filter((a) => {
        const cv = a.condition_value?.toLowerCase()
        return (
          cv === weather.bands.temp ||
          cv === weather.bands.wind ||
          cv === weather.bands.pressure ||
          cv === weather.bands.precip
        )
      })
    }

    // 262
    const riverConditions = riverResult?.river_conditions ?? null
    const riverNote = !ADVICE_V3 || !RIVER_TYPES.has(waterTypeId) ? null
      : riverConditions ? null
      : riverResult?.unavailable_reason === 'no_gauge' ? 'No river gauge near this venue.'
      : 'River readings unavailable right now.'

    // 262: the venue's sections, the plan rows for its water kind and season, and the new fields.
    let v3: Record<string, unknown> & { prose_note?: string | null } = {}
    let seasonClosed = false // 309: the season gate
    if (ADVICE_V3) {
      if (sliceResult?.error) console.error('venue_slices read failed', sliceResult.error)
      const advice = sliceResult?.data?.advice ?? null
      const archetype = resolveArchetype(advice?.v?.a, waterTypeId)
      const season = seasonBucket(month)
      type OldPlanRow = { slot: number; label: string; rig: string; flies: string; where_text: string; why: string }
      let planRows: OldPlanRow[] | null = null
      // deno-lint-ignore no-explicit-any
      let planError: any = null
      // 309: the facts, the season gate, and (for rows that carry `meta`) the engine's day plan.
      const rulesLine: string | null = PLAN_ENGINE_V6 ? (factsResult?.data?.rules_line ?? null) : null
      const gate: SeasonStatus = PLAN_ENGINE_V6 ? seasonStatus(facts.seasons, date) : { open: true, reopens: null, migratory: [], migratory_open: [] }
      const day = PLAN_ENGINE_V6 ? dayStatus(parseClosedDays(factsResult?.data?.closed_days), date) : { open: true, text: null }
      const presentation = seasonPresentation(gate, day, SAFETY_FIRST_V9 ? factsResult?.data?.closure : null)
      seasonClosed = presentation.closed
      let enginePlan: ReturnType<typeof dayPlan> | null = null
      let planMessage: string | null = presentation.message
      if (!seasonClosed && stopLine) planMessage = safetyLines(day_state).find(l => l.id === stopLine.id)!.title
      if (PLAN_ENGINE_V6) {
        if (factsResult?.error) console.error('venue_plan_facts read failed', factsResult.error)
        const kind = facts.kind ?? waterKindFor(archetype)
        const familyKind = RIVER_TYPES.has(waterTypeId) ? 'river_spate' : 'stillwater_small'
        const { data: allRows, error } = await sb.from('advice_tactical_plans')
          .select('water_kind, season, slot, label, rig, flies, where_text, why, meta')
          .in('water_kind', [...new Set([kind, familyKind, 'stillwater_small'])]).limit(400)
        planError = error
        const rows = (allRows ?? []) as PlanDbRow[]
        if (hasMeta(rows)) {
          // New format. Only a kind with no plans at all falls back, to its own family.
          const useKind = rows.some((r) => r.water_kind === kind) ? kind : familyKind
          if (seasonClosed || stopLine) {
            // closed or safety stop: no rows; the message already says until when
          } else if (facts.lat == null || facts.lon == null) {
            planMessage = 'No plan: this venue has no position to work out the day from.'
          } else {
            try {
              enginePlan = dayPlan(buildPlanDoc(rows.filter((r) => r.water_kind === useKind)),
                { ...facts, boats: boatOff ? 0 : facts.boats, lat: facts.lat, lon: facts.lon, kind: useKind }, date,
                PLAN_BY_DAY_V10 ? day_state : null)
              planMessage = enginePlan.message
            } catch (e) {
              console.error('plan engine failed', e)
              planMessage = 'Plan unavailable right now.'
            }
          }
        } else {
          // Old format (master has not loaded the new plans yet): the pre-309 choice of rows.
          const pick = (k: string) => rows.filter((r) => r.water_kind === k && r.season === season)
          planRows = pick(waterKindFor(archetype))
          if (!planRows.length) planRows = pick('stillwater_small')
        }
      } else {
        ({ data: planRows, error: planError } = await sb.from('advice_tactical_plans')
          .select('slot, label, rig, flies, where_text, why')
          .eq('water_kind', waterKindFor(archetype)).eq('season', season).limit(10))
        if (!planRows?.length) {
          ({ data: planRows, error: planError } = await sb.from('advice_tactical_plans')
            .select('slot, label, rig, flies, where_text, why')
            .eq('water_kind', 'stillwater_small').eq('season', season).limit(10))
        }
      }
      if (planError) console.error('advice_tactical_plans read failed', planError)

      // 262: the forecast in the units the templates use. Wind is stored in m/s (259);
      // mph is worked out here, once, with the existing MPH_PER_MS.
      const daily = weather ? {
        temp_max_c: weather.temp_max_c, temp_avg_c: weather.temp_avg_c,
        wind_max_mph: weather.wind_max_ms == null ? null : weather.wind_max_ms * MPH_PER_MS,
        wind_direction: weather.wind_direction_deg ?? null,
        cloud_pct: weather.cloud_cover_pct ?? null, precip_mm: weather.precip_mm,
      } : null
      const monthData = advice?.m?.[String(month).padStart(2, '0')] ?? null
      // 309: the engine's rows keep the five fields the apps read (`flies` stays the text) and add
      // from / to / fly_names / notes; the read of the day uses the eight buckets on the shifted month.
      const fill = planTextFiller(daily ?? {})
      const tacticalPlan = seasonClosed || stopLine ? []
        : enginePlan ? enginePlan.rows.map((r) => ({
            label: fill(r.label), rig: fill(r.rig), flies: fill(r.flies_text), where: fill(r.where), why: fill(r.why),
            from: r.from, to: r.to, fly_names: r.flies, notes: r.notes,
            ...(PLAN_BY_DAY_V10 ? { variant: r.variant ?? null, expect: r.expect ?? null } : {}),
          }))
        : buildTacticalPlan(daily ?? {}, planRows ?? [])
      // 340: one sourced line per topic
      const readLines = READ_V11 && !seasonClosed && !stopLine ? composeRead(day_state, READ_LINES, false) : []
      const venueFlies = (advice?.f && !seasonClosed)
        ? filterFliesForMonth(useRank ? filterVenueFlies(advice.f, rankRows, catalogue, flyBans, 999) : advice.f, month, 12)
        : []
      // 341/342: the flies the card shows (the water's own list, else the recommended ones) dressed for the day, under their own names
      let fliesToday: ReturnType<typeof dressFlies>['flies'] = []
      let changedToday: string[] = []
      if (FLIES_BY_DAY_V12 && !seasonClosed && !stopLine) {
        const shown = venueFlies.length ? venueFlies.map((f) => f.n) : flyRecs.map((r) => r.fly_name)
        const dressed = dressFlies(shown.slice(0, 12).map((name) => ({ ...catalogueFly(catalogueResult, name), name })), day_state, FLY_RULES)
        fliesToday = useRank
          ? filterVenueFlies(dressed.flies.map((f) => ({ ...f, n: f.name })), rankRows, catalogue, flyBans, 12).map(({ n: _n, ...f }) => f)
          : dressed.flies
        changedToday = [...dressed.changes, ...tacticalPlan.filter((r) => 'variant' in r && r.variant).map((r) => `${planRowName(r.label)}: changed for today`)].slice(0, 3)
      }
      const readMonth = enginePlan ? Number(enginePlan.effective_date.slice(5, 7)) : month

      // 284: a read error is logged and treated as no rows; it never fails the advice.
      let diaryDetail: DiaryDetail | null = null
      if (DIARY_ON) {
        if (catchPointsResult?.error) console.error('venue_catch_points read failed', catchPointsResult.error)
        if (depthRetrieveResult?.error) console.error('venue_depth_retrieve read failed', depthRetrieveResult.error)
        if (catchTimesResult?.error) console.error('venue_catch_times read failed', catchTimesResult.error)
        diaryDetail = buildDiaryDetail(
          catchPointsResult?.data ?? [], depthRetrieveResult?.data ?? [], catchTimesResult?.data ?? [], month)
      }

      v3 = {
      ...(SAFETY_FIRST_V9 ? { day_state, safety_lines: safetyLines(day_state, seasonClosed), species_note: presentation.species_note } : {}),
      schema_version: 3,
      generated_at: new Date().toISOString(),
      valid_for_date: date,
      archetype,
      forecast_available: weather != null,
      // 310: MET Norway's credit, wherever its forecast is shown
      weather_credit: (WEATHER_METNO_V8 && weather && date >= londonDate(new Date().toISOString())) ? METNO_CREDIT : null,
      forecast_note: weather ? null
        : 'No live forecast for this date (more than about 14 days ahead, or the weather service failed). Showing typical guidance for the month.',
      ...(READ_V11 ? { read_lines: readLines } : {}),
      flies_today: fliesToday,
      changed_today: changedToday,
      versions: { bands: ADVICE_BANDS.version, read_lines: READ_LINES._about }, // 340
      read_text: READ_V11 ? (readLines.map((l) => l.text).join(' ') || null) : (!daily || seasonClosed || stopLine) ? null : PLAN_ENGINE_V6
        ? buildReadText(daily, readMonth, { eight: true, grayling: facts.species?.includes('grayling') ?? false,
            water: facts.kind?.startsWith('river') ? 'river' : facts.kind?.startsWith('stillwater') ? 'stillwater' : undefined,
            boats: facts.boats == null ? null : Number(facts.boats) })
        : buildReadText(daily, month),
      tactical_plan: tacticalPlan,
      ...(PLAN_BY_DAY_V10 && PLAN_ENGINE_V6 ? { plan_dropped: enginePlan?.dropped ?? [] } : {}),
      venue_flies: venueFlies,
      ...(PLAN_ENGINE_V6 ? { // 309
        plan_message: planMessage,
        plan_kind: enginePlan?.kind ?? null,
        plan_season: enginePlan?.season ?? null,
        fishable: enginePlan?.fishable ?? null,
        season_status: presentation.status,
        rules_line: rulesLine,
        // 324: true / false / null (unknown), from master’s venue facts.
        boats: facts.boats == null ? null : Number(facts.boats) === 1,
      } : {}),
      monthly_hatches: (seasonClosed ? [] : (monthData?.h ?? [])).map((h: Record<string, string>) => ({
        species: h.sp, family: h.fa || null, time_of_day: h.tod || null, notes: h.no || null })),
      monthly_narrative: seasonClosed ? null : (monthData?.wn || null),
      top_spots: (seasonClosed ? [] : (advice?.sp ?? [])).map(([name, mentions]: [string, number]) => ({ name, mentions })),
      ...(DIARY_ON ? { diary_detail: diaryDetail } : {}), // 284
      venue_tips: (advice?.t ?? []).map(([title, content]: [string, string]) => ({ title, content })),
      n_reports: advice?.n ?? null,
      slice_built_at: sliceResult?.data?.slice_built_at ?? null,
      river_conditions: riverConditions,
      river_note: riverNote,
      prose_note: null as string | null,
      }
    }

    /* ── assemble structured response ── */
    const structured = {
      venue: {
        venue_id: venue.venue_id,
        name: venue.name,
        full_name: venue.full_name,
        water_type_id: waterTypeId,
        river_name: venue.river_name,
        latitude: venue.latitude,
        longitude: venue.longitude,
      },
      date,
      // 261: with MATCH_V2 the weather object also says which bands were used
      weather: (MATCH_V2 && weather) ? {
        ...weather,
      rule_bands: ruleBands,
      water_temp_c: waterTempC,
      cloud_cover_pct: weather.cloud_cover_pct,
      ...(PROSE_FACTS_V4 ? { engine_bands: engineBands } : {}), // 263
      } : weather,
      confidence_tier: confidenceTier,
      confidence_score: confidence?.confidence_score ?? null,
      fly_recommendations: seasonClosed ? [] : flyRecs.slice(0, 12), // 309: none on a closed day
      weather_effects: (seasonClosed ? [] : relevantEffects).slice(0, 6).map((e) => ({
        variable: e.variable,
        condition: e.condition_value,
        effect_size: e.effect_size,
        mean_catch: e.mean_catch,
        baseline_catch: e.baseline_catch,
        confidence: e.confidence,
        n_sessions: e.n_sessions,
      })),
      condition_advice: (seasonClosed ? [] : relevantCondAdvice).slice(0, 4).map((a) => ({
        condition_type: a.condition_type,
        condition_value: a.condition_value,
        fly_adjustments: a.fly_adjustments,
        method_adjustments: a.method_adjustments,
        catch_modifier: a.catch_modifier,
      })),
      hatches: (seasonClosed ? [] : hatches).map((h) => ({
        species: h.species_name,
        intensity: h.hatch_intensity,
        confidence: h.confidence,
        recommended_flies: h.recommended_flies,
      })),
      sunrise: weather?.sunrise ?? null,
      sunset: weather?.sunset ?? null,
      prose: null as string | null,
      // 262: the added fields; none when ADVICE_V3 is false
      ...v3,
    }

    /* ── optional prose generation via Lovable AI ── */
    if (includeProse && ADVICE_V3 && (seasonClosed || stopLine)) {
      // 333: closed waters and flood/hot-river stops get no paid fishing text; keep the plan message.
      structured.prose_note = (v3.plan_message as string | null) ?? 'Closed'
    } else if (includeProse && ADVICE_V3) {
      // 262: Claude, under the 247 quota. Quota is taken here, right before the paid call, so a
      // no-prose request costs nothing. A refusal or failure still returns the structured advice.
      const allowed = await consumeAiQuota(sb, auth.user.id, 'get-venue-advice', 20)
      if (!allowed) {
        structured.prose_note = AI_QUOTA_EXCEEDED_MESSAGE
      } else {
        try {
          const result = await callAnthropic({
            systemPrompt: PROSE_SYSTEM,
            messages: [{ role: 'user', content: buildProsePrompt(structured) }],
            maxTokens: 500,
            temperature: 0.4,
          })
          structured.prose = result.text || null
          if (!structured.prose) structured.prose_note = 'Advice text unavailable right now.'
        } catch (e) {
          console.error('Prose generation failed (non-fatal):', e)
          structured.prose = null
          structured.prose_note = 'Advice text unavailable right now.'
        }
      }
    } else if (includeProse) {
      try {
        const apiKey = Deno.env.get('LOVABLE_API_KEY')
        if (apiKey) {
          const prompt = buildProsePrompt(structured)
          const aiRes = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'google/gemini-2.5-flash-lite',
              messages: [
                { role: 'system', content: PROSE_SYSTEM },
                { role: 'user', content: prompt },
              ],
              max_tokens: 500,
              temperature: 0.4,
            }),
          })
          if (aiRes.ok) {
            const aiJson = await aiRes.json()
            structured.prose = aiJson.choices?.[0]?.message?.content ?? null
          }
        }
      } catch (e) {
        console.error('Prose generation failed (non-fatal):', e)
      }
    }

    return await respond(structured)

  } catch (err) {
    if (err instanceof TestInputError) return new Response(JSON.stringify({ error: err.message }), { status: 400, headers })
    const badBody = badBodyResponse(err, corsHeaders);
    if (badBody) return badBody;
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error('get-venue-advice error:', err)
    return new Response(JSON.stringify({ error: 'Internal error' }), { status: 500, headers })
  }
})

/* ── prose prompt builder ── */
function buildProsePrompt(data: Record<string, unknown>): string {
  const v = data.venue as Record<string, unknown>
  const w = data.weather as Record<string, unknown> | null
  const flies = (data.fly_recommendations as Array<{ fly_name: string; source: string }>).map((f) => f.fly_name).join(', ')
  const hatches = (data.hatches as Array<{ species: string; intensity: string }>).map((h) => `${h.species} (${h.intensity})`).join(', ')

  let prompt = `Venue: ${v.name} (${v.river_name || 'stillwater'})\nDate: ${data.date}\n`
  if (w) {
    const bands = w.bands as Record<string, string>
    // People read wind in mph; only the banding is m/s (prompt 259).
    const mph = (ms: unknown) => Math.round((ms as number) * MPH_PER_MS)
    const windText = w.wind_mean_ms == null
      ? 'wind unknown'
      : `wind ${mph(w.wind_mean_ms)} mph${w.wind_max_ms == null ? '' : `, up to ${mph(w.wind_max_ms)} mph`} (${bands.wind})`
    if (PROSE_FACTS_V4) {
    // 263: rule bands (the ones the advice matched on), air labelled as air, the water estimate
    // on its own line, no pressure (the sourced rules hold none: no evidence it affects trout).
    const rb = (w.rule_bands ?? {}) as Record<string, string | null>
    const dir = w.wind_direction_deg == null ? '' : ` from the ${windDirSector(w.wind_direction_deg as number)}`
    prompt += `Air temperature (not water): mean ${w.temp_avg_c}°C, ${rb.temperature ?? 'band unknown'}\n`
    prompt += `Wind: ${w.wind_mean_ms == null ? 'unknown' : `${mph(w.wind_mean_ms)} mph mean`}` +
      `${w.wind_max_ms == null ? '' : `, up to ${mph(w.wind_max_ms)} mph`}${dir}${rb.wind ? ` (${rb.wind})` : ''}\n`
    prompt += `Rain: ${w.precip_mm ?? 0} mm (${rb.rainfall ?? 'unknown'})\n`
    if (w.cloud_cover_pct != null) prompt += `Cloud cover: ${Math.round(w.cloud_cover_pct as number)}%${rb.light ? ` (${rb.light})` : ''}\n`
    if (w.water_temp_c != null) prompt += `Estimated water temperature: ${w.water_temp_c}°C${rb.water_temp ? ` (${rb.water_temp})` : ''} (estimated from the past days' air, not measured)\n`
    if (rb.river_state) prompt += `River state: ${rb.river_state}\n`
    } else {
    prompt += `Weather: ${w.temp_avg_c}°C (${bands.temp}), ${windText}, pressure ${w.pressure_hpa}hPa (${bands.pressure}), ${bands.precip}\n`
    }
    prompt += `Sunrise: ${w.sunrise}, Sunset: ${w.sunset}\n`
  }
  prompt += `Confidence tier: ${data.confidence_tier}\n`
  prompt += `Top flies: ${flies}\n`
  if (hatches) prompt += `Active hatches: ${hatches}\n`

  const effects = data.weather_effects as Array<{ variable: string; condition: string; effect_size: number }>
  if (effects?.length) {
    prompt += `Weather effects on catch: ${effects.map((e) => `${e.variable}=${e.condition} → ${e.effect_size > 0 ? '+' : ''}${(e.effect_size * 100).toFixed(0)}%`).join(', ')}\n`
  }

  const advice = data.condition_advice as Array<{ condition_type: string; condition_value?: string | null; fly_adjustments: string; method_adjustments: string }>
  if (advice?.length) {
    // 263: each rule is prefixed with its value as well as its type
    prompt += `Condition advice: ${advice.map((a) => `${a.condition_type}${PROSE_FACTS_V4 && a.condition_value ? ` ${a.condition_value}` : ''}: flies→${a.fly_adjustments}, methods→${a.method_adjustments}`).join('; ')}\n`
  }

  if (ADVICE_V3) {
    // 262: the read of the day, the first two plan rows and the venue's own flies
    if (data.read_text) prompt += `Read of the day: ${data.read_text}\n`
    const plan = ((data.tactical_plan ?? []) as Array<{ label: string; rig: string; flies: string; where: string; why: string; notes?: string[] }>).slice(0, 2)
    if (plan.length) {
      prompt += `Tactical plan: ${plan.map((r) => `${r.label}: rig ${r.rig}; flies ${r.flies}; where ${r.where}; why ${r.why}${r.notes?.length ? `; notes ${r.notes.join('; ')}` : ''}`).join(' | ')}\n`
    }
    const venueFlies = ((data.venue_flies ?? []) as Array<{ n: string }>).slice(0, 6).map((f) => f.n).join(', ')
    if (venueFlies) prompt += `Venue's own flies this month: ${venueFlies}\n`
    // 284: one line of diary facts, with the counts they rest on
    if (DIARY_ON && data.diary_detail) {
      prompt += `${diaryFactsLine(data.diary_detail as DiaryDetail, new Date(data.date as string).getMonth() + 1)}\n`
    }
    // 309: the fishery's own rules, which the text must not contradict
    if (PLAN_ENGINE_V6 && data.rules_line) {
      prompt += `Fishery rules (the advice must not contradict these, and must not suggest anything they forbid): ${capString(String(data.rules_line), 400)}\n`
    }
    prompt += `Use only the flies named in the data above; do not name any other fly.\n`
    if (PROSE_FACTS_V4) {
      prompt += `Air and water temperatures are different: quote a water temperature only from "Estimated water temperature", and say it is an estimate. Do not mention air pressure. Write plain paragraphs: no headings, no bullet points, no markdown.\n`
    }
  }

  return prompt
}
