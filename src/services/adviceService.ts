import { supabase } from '@/integrations/supabase/client'
import { logEvent } from '@/services/eventLogger'

// 264: venue advice from get-venue-advice (+ v2 sections_only). false = the pre-264 path, exactly.
export const VENUE_ADVICE_V5 = true

// Legacy types kept for backward compatibility with existing components
export interface WeatherData {
  temperature: number
  windSpeed: number
  windDirection: string
  conditions: string
  precipitation: number
  precipitationProbability: number
  humidity: number
  pressure: number
  isFallback?: boolean
  /** 306: set when the date is beyond the forecast range; no numbers are real then. */
  availableFrom?: string
}

export interface Location {
  name: string
  coordinates: [number, number]
  type: 'hotSpot' | 'goodArea' | 'entryPoint'
  description: string
}

export class AdviceServiceError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly originalError?: unknown
  ) {
    super(message)
    this.name = 'AdviceServiceError'
  }
}

export class ServiceMisconfiguredError extends AdviceServiceError {
  constructor(message?: string) {
    super(message ?? 'Backend is temporarily misconfigured. Please contact support.', 'SERVICE_MISCONFIGURED')
    this.name = 'ServiceMisconfiguredError'
  }
}

// Prompt 237 — server returned 422 venue_not_found.
export class VenueNotFoundError extends AdviceServiceError {
  readonly submitted: string
  readonly suggestions: { venue_id: string; name: string }[]
  constructor(submitted: string, suggestions: { venue_id: string; name: string }[], message?: string) {
    super(message ?? `We couldn't find "${submitted}".`, 'VENUE_NOT_FOUND')
    this.name = 'VenueNotFoundError'
    this.submitted = submitted
    this.suggestions = suggestions
  }
}

// Reads a Supabase functions.invoke error and returns the parsed response body, or null.
async function readFunctionErrorBody(err: unknown): Promise<{ error?: string; message?: string } | null> {
  try {
    const ctx = (err as any)?.context
    if (!ctx) return null
    if (typeof ctx.json === 'function') {
      const body = await ctx.json()
      return body ?? null
    }
    if (typeof ctx.text === 'function') {
      const raw = await ctx.text()
      try { return JSON.parse(raw) } catch { return null }
    }
  } catch { /* swallow */ }
  return null
}

export interface ModelInfo {
  params_source: 'tuned' | 'global_default' | 'hardcoded_fallback'
  data_quality: 'full' | 'limited' | 'insufficient'
  report_count: number
  rod_mae: number | null
  confidence_interval: [number, number] | null
  character_notes: string | null
}

export interface PredictionData {
  rod_average: {
    predicted: number
    range: [number, number]
    confidence: 'HIGH' | 'MEDIUM' | 'LOW'
  }
  methods: { method: string; frequency?: number; score?: number }[]
  flies: { fly: string; frequency?: number; score?: number }[]
  spots: { spot: string; frequency?: number; score?: number }[]
}

export interface FishingAdviceResponse {
  advice: string
  prediction: PredictionData
  locations?: { name: string; type: string }[]
  weatherData?: any
  queryId?: string
  tier: 'free' | 'premium'
  season?: string
  weatherCategory?: string
  reportCount?: number
  model_info?: ModelInfo
}

// ============================================================
// ADVICE v2 — types and function
// ============================================================

export interface TacticalData {
  techniques: { technique: string; weighted_catches: number; weighted_minutes: number; score: number }[];
  flies: { fly: string; weighted_catches: number; score: number }[];
  spots: { spot: string; weighted_catches: number; score: number }[];
  catch_by_hour: Record<string, number>;
  session_count: number;
  period_count: number;
}

export interface PersonalData {
  has_personal: boolean;
  general_ability?: number;
  total_sessions?: number;
  total_fish?: number;
  catch_rate?: number;
  fish_per_hour?: number;
  technique_stats?: Record<string, any>;
  message?: string;
}

export interface ConfidenceData {
  report_data: 'high' | 'medium' | 'low';
  tactical_data: 'high' | 'medium' | 'low' | 'none';
  personal_data: 'available' | 'insufficient';
}

export interface AdviceV2Response {
  advice: string;
  prediction: PredictionData;
  tactical: TacticalData;
  personal: PersonalData;
  tier: string;
  season: string;
  reportCount: number;
  matchedReportCount: number;
  sessionCount: number;
  queryId: string | null;
  weather: {
    temp: number;
    wind_speed: number;
    wind_dir: string;
    conditions: string;
    pressure: number;
    humidity: number;
    is_historical: boolean;
  };
  confidence: ConfidenceData;
  model_info: {
    params_source: string;
    data_quality: string;
    character_notes: string | null;
  };
}

// v2: calls get-ai-advice-v2 which orchestrates all 4 processes internally
export async function getAdviceV2(
  venue: string,
  date: string,
  waterTypeOverride?: 'stillwater' | 'river',
): Promise<AdviceV2Response> {
  const { data: { user } } = await supabase.auth.getUser()

  const { data, error } = await supabase.functions.invoke('get-ai-advice-v2', {
    body: {
      venue_name: venue,
      target_date: date,
      user_id: user?.id ?? null,
      water_type_override: waterTypeOverride ?? null,
    }
  })

  if (error) {
    const body = await readFunctionErrorBody(error)
    if (body?.error === 'service_misconfigured') {
      throw new ServiceMisconfiguredError(body.message)
    }
    if (body?.error === 'venue_not_found') {
      throw new VenueNotFoundError(
        (body as any).submitted ?? venue,
        ((body as any).suggestions ?? []) as { venue_id: string; name: string }[],
        body.message,
      )
    }
    throw new AdviceServiceError(error.message || 'Failed to get advice v2')
  }
  return data as AdviceV2Response
}

// Legacy: calls original get-fishing-advice
export async function getBasicAdvice(
  venue: string,
  date: string,
  weatherData?: { temperature: number; windSpeed: number; precipitation: number },
  waterTypeOverride?: 'stillwater' | 'river',
): Promise<FishingAdviceResponse> {
  const { data: { user } } = await supabase.auth.getUser()
  const { data, error } = await supabase.functions.invoke('get-fishing-advice', {
    body: { venue, date, userId: user?.id, weatherData, waterTypeOverride: waterTypeOverride ?? null }
  })
  
  if (error) {
    const body = await readFunctionErrorBody(error)
    if (body?.error === 'service_misconfigured') {
      throw new ServiceMisconfiguredError(body.message)
    }
    throw new Error(error.message || 'Failed to get advice')
  }
  return data as FishingAdviceResponse
}

// Smart router: uses v2 for all users (falls back to legacy on error)
// Returns AdviceV2Response if v2 succeeds, FishingAdviceResponse if fallback
export async function getFishingAdvice(
  venue: string,
  date: string,
  _weatherData?: { temperature: number; windSpeed: number; precipitation: number; pressure?: number; humidity?: number },
  _isPremium: boolean = false,
  waterTypeOverride?: 'stillwater' | 'river',
): Promise<AdviceV2Response | FishingAdviceResponse> {
  logEvent('advice.request', { venue, date, waterTypeOverride: waterTypeOverride ?? null })
  try {
    const result = await getAdviceV2(venue, date, waterTypeOverride)
    logEvent('advice.received', {
      venue,
      date,
      from: 'v2',
      water_type_in_response: (result as any)?.venue?.water_type ?? (result as any)?.weather?.water_type ?? null,
      season: (result as any)?.season ?? null,
      tactical_fly_count: (result as any)?.tactical?.flies?.length ?? null,
      had_weather: !!(result as any)?.weather,
      slice_used: (result as any)?.slice_used ?? false,
      slice_top_flies: (result as any)?.slice_top_flies ?? [],
      slice_built_at: (result as any)?.slice_built_at ?? null,
    })
    return result
  } catch (err) {
    if (err instanceof ServiceMisconfiguredError) {
      // v1 (get-fishing-advice) shares the same service-role secret — no point in falling back.
      logEvent('advice.service_misconfigured', { venue, date })
      throw err
    }
    if (err instanceof VenueNotFoundError) {
      // Don't fall back — v1 would generate ungrounded advice. Surface to UI.
      logEvent('advice.venue_not_found', { venue, date, suggestions: err.suggestions.length })
      throw err
    }
    logEvent('advice.fallback_v1', { venue, date, error: (err as Error).message })
    console.error('v2 advice failed, falling back to legacy:', err)
    const result = await getBasicAdvice(venue, date, _weatherData, waterTypeOverride)
    logEvent('advice.received', {
      venue,
      date,
      from: 'v1',
      tier: (result as any)?.tier ?? null,
      season: (result as any)?.season ?? null,
      weatherCategory: (result as any)?.weatherCategory ?? null,
    })
    return result
  }
}

// ============================================================
// 264 — venue advice from get-venue-advice, sections from v2
// ============================================================

/** The parts of get-venue-advice's answer the Results page reads. Every field may be absent. */
export interface VenueAdviceResponse {
  schema_version?: number
  query_id?: string
  venue?: { venue_id: string; name: string; water_type_id?: number | null; river_name?: string | null; county?: string | null }
  date?: string
  // 312: the fields the one advice card reads
  plan_kind?: string | null
  confidence_tier?: string | null
  confidence_score?: number | null
  n_reports?: number | null
  sunrise?: string | null
  sunset?: string | null
  weather?: {
    temp_avg_c?: number | null
    temp_min_c?: number | null
    temp_max_c?: number | null
    wind_max_ms?: number | null
    wind_direction_deg?: number | null
    pressure_hpa?: number | null
    sunrise?: string | null
    sunset?: string | null
    wind_mean_ms?: number | null
    precip_mm?: number | null
    cloud_cover_pct?: number | null
    water_temp_c?: number | null
    engine_bands?: Record<string, string | null>
  } | null
  forecast_available?: boolean
  forecast_note?: string | null
  weather_credit?: string | null // 310: "Weather data from MET Norway"
  prose?: string | null
  prose_note?: string | null
  read_text?: string | null
  tactical_plan?: { label: string; rig: string; flies: string; where: string; why: string; from?: string; to?: string; fly_names?: string[]; notes?: string[]; variant?: string | null; expect?: string | null }[]
  plan_dropped?: { slot: number; label: string; variant: string; reason: string }[]
  // 340
  read_lines?: { topic: string; band: string; text: string }[]
  versions?: { bands: string | number; read_lines: string }
  // 341
  flies_today?: { name: string; size: string | null; weight: string | null; moved: number }[]
  changed_today?: string[]
  // 309
  plan_message?: string | null
  season_status?: { open: boolean; reopens: string | null; migratory?: string[]; migratory_open?: string[] } | 'closed' | 'migratory_only'
  day_state?: Record<string, unknown>
  safety_lines?: { id: string; kind: 'stop' | 'warning' | 'safety' | 'note'; title: string; text: string }[]
  species_note?: { id: string; text: string } | null
  rules_line?: string | null
  venue_flies?: { n: string; r?: string; s?: number; o?: number }[]
  top_spots?: { name: string; mentions?: number }[]
  monthly_hatches?: { species: string; family?: string | null; time_of_day?: string | null; notes?: string | null }[]
  monthly_narrative?: string | null
  river_conditions?: {
    station?: { label?: string; river?: string | null; distance_km?: number }
    level?: { latest?: number; latest_date?: string; unit?: string; trend?: string }
    flow?: { latest?: number; latest_date?: string; unit?: string; trend?: string }
    recent_rain_mm_7d?: number | null
    forecast_rain_mm_ahead?: number | null
    projected_trend?: string
    state_label?: string
    band?: string
    band_source?: "gauge" | "rain" | "test"
    advice?: string
  } | null
  river_note?: string | null
  venue_tips?: { title: string; content: string }[]
  slice_built_at?: string | null
  /** 284: what shared diaries show at this venue; null when there is nothing. Same for everyone. */
  diary_detail?: {
    points_hidden?: "objected"
    points: { latitude: number; longitude: number; month: number; year: number; species?: string | null; fly_name?: string | null }[]
    month_points: number
    month_flies: { fly: string; n: number }[]
    depth_retrieve: { depth_zone: string; retrieve: string; line_type: string; n_catches: number; n_sessions: number }[]
    catch_times: { hour_local: number; n_catches: number }[]
    best_hours: { from: number; to: number; n_catches: number } | null
    n_catches: number
    n_sessions: number
  } | null
  /** 284: the signed-in angler's own record at this venue; null with no diary session there. */
  personal_record?: {
    n_sessions: number
    n_catches: number
    n_sessions_month: number
    n_catches_month: number
    flies: { fly: string; n: number }[]
    depths: { depth_zone: string; n: number }[]
    best_hours: { from: number; to: number; n_catches: number } | null
    blended_flies: { fly: string; score: number; own_n: number; shared_n: number }[]
    contrast: string | null
  } | null
}

/** Wind as people read it: mean m/s from the service, shown in whole mph. */
export const MPH_PER_MS = 2.23694
export function windMph(ms: number | null | undefined): number | null {
  return typeof ms === 'number' && Number.isFinite(ms) ? Math.round(ms * MPH_PER_MS) : null
}

/** The list Order Flies starts from: the venue's own flies, by name. */
export function orderFliesFromVenueFlies(venueFlies: { n: string }[] | null | undefined): { fly: string }[] {
  return (venueFlies ?? []).filter((f) => !!f?.n).map((f) => ({ fly: f.n }))
}

export interface VenueAdviceV5Result {
  venueAdvice: VenueAdviceResponse
  /** The v2 sections (rod average, methods, diary network, personal, confidence); null when that call failed. */
  sections: AdviceV2Response | null
}

// Both calls go out together. get-venue-advice decides success: a 422 venue_not_found raises
// VenueNotFoundError, any other failure raises AdviceServiceError. There is no v1 fallback.
// A failed sections call only leaves `sections` null.
export async function getVenueAdviceV5(
  venueId: string,
  venueName: string,
  date: string,
): Promise<VenueAdviceV5Result> {
  logEvent('advice.request', { venue: venueName, venue_id: venueId, date, path: 'v5' })
  const { data: { user } } = await supabase.auth.getUser()

  const [adviceRes, sectionsRes] = await Promise.all([
    supabase.functions.invoke('get-venue-advice', {
      body: { venue_id: venueId, date, include_prose: true, save_query: true },
    }),
    supabase.functions
      .invoke('get-ai-advice-v2', {
        body: { venue_name: venueName, target_date: date, user_id: user?.id ?? null, sections_only: true },
      })
      .catch((e) => ({ data: null, error: e })),
  ])

  if (adviceRes.error) {
    const body = await readFunctionErrorBody(adviceRes.error)
    if (body?.error === 'service_misconfigured') {
      logEvent('advice.service_misconfigured', { venue: venueName, date })
      throw new ServiceMisconfiguredError(body.message)
    }
    if (body?.error === 'venue_not_found') {
      const suggestions = ((body as any).suggestions ?? []) as { venue_id: string; name: string }[]
      logEvent('advice.venue_not_found', { venue: venueName, date, suggestions: suggestions.length })
      throw new VenueNotFoundError((body as any).submitted ?? venueName, suggestions, body.message)
    }
    logEvent('advice.failed', { venue: venueName, date, path: 'v5', error: adviceRes.error.message })
    throw new AdviceServiceError(body?.message || body?.error || adviceRes.error.message || 'Failed to get advice')
  }

  if (sectionsRes.error) {
    console.warn('[advice] sections unavailable; the card is shown without them:', sectionsRes.error)
  }
  const venueAdvice = adviceRes.data as VenueAdviceResponse
  const sections = sectionsRes.error ? null : (sectionsRes.data as AdviceV2Response | null)
  logEvent('advice.received', {
    venue: venueName,
    date,
    from: 'v5',
    had_prose: !!venueAdvice?.prose,
    had_sections: !!sections,
    had_weather: !!venueAdvice?.weather,
    slice_built_at: venueAdvice?.slice_built_at ?? null,
  })
  return { venueAdvice, sections }
}
