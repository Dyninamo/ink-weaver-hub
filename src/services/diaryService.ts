import { supabase } from "@/integrations/supabase/client";
import { logEvent } from "@/services/eventLogger";
import { loadTestFixtures, isTestSession } from "@/lib/testFixtures";
import { compareEventTime, eventTimeMs } from "@/lib/eventTime";

// ============================================================
// TYPES
// ============================================================

export interface FishingSession {
  id: string;
  user_id: string;
  venue_name: string;
  venue_id: string | null;
  venue_type: string;
  session_date: string;
  start_time: string | null;
  end_time: string | null;
  duration_minutes: number | null;
  fishing_type: string | null;
  plan: string | null;
  rods: number;
  weather_temp: number | null;
  weather_wind_speed: number | null;
  weather_wind_dir: string | null;
  weather_pressure: number | null;
  weather_conditions: string | null;
  satisfaction_score: number | null;
  would_return: boolean | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SessionEvent {
  id: string;
  session_id: string;
  event_type: 'catch' | 'blank' | 'change' | 'got_away';
  /** 274: NULL on a passport event whose return recorded no time. */
  event_time: string | null;
  sort_order: number;
  species: string | null;
  weight_lb: number | null;
  weight_oz: number | null;
  weight_display: string | null;
  length_inches: number | null;
  measurement_mode: string | null;
  fly_pattern: string | null;
  fly_size: number | null;
  rig_position: string | null;
  style: string | null;
  rig: string | null;
  line_type: string | null;
  retrieve: string | null;
  flies_on_cast: any | null;
  spot: string | null;
  depth_zone: string | null;
  blank_confidence: string | null;
  blank_reason: string | null;
  change_from: any | null;
  change_to: any | null;
  change_reason: string | null;
  got_away_stage: string | null;
  fly_known: boolean | null;
  size_estimate: string | null;
  event_temp: number | null;
  event_wind_speed: number | null;
  event_wind_dir: string | null;
  event_pressure: number | null;
  event_conditions: string | null;
  is_best_fish: boolean;
  photo_url: string | null;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy?: number | null;
  /** 282: how the position was set; NULL = not recorded. */
  position_source?: 'gps' | 'trail' | 'manual' | null;
}

export interface RodSetup {
  id: string;
  user_id: string;
  name: string;
  rod_name: string | null;
  style: string | null;
  rig: string | null;
  line_type: string | null;
  retrieve: string | null;
  depth_zone: string | null;
  default_flies: any | null;
  usage_count: number;
  last_used_at: string | null;
}

// Per-position fly entry on the cast.
// New shape (since FlyPicker integration): { pattern, size }.
// Legacy shape (older sessions): plain string. Normalised at read-time.
export interface FlyOnCast {
  pattern: string;
  size: number | null;
}

export type FliesOnCast = Record<string, FlyOnCast>;

// Current setup state tracked during a session
export interface CurrentSetup {
  style: string | null;
  rig: string | null;
  line_type: string | null;
  retrieve: string | null;
  flies_on_cast: FliesOnCast | null;
  spot: string | null;
  depth_zone: string | null;
  /**
   * Number of droppers on the cast (so total positions = dropper_count + 1).
   * Null when the rod row hasn't been read or doesn't exist. Per prompt 182 §1a.
   */
  dropper_count: number | null;
}

/**
 * Normalise the polymorphic flies_on_cast JSON loaded from Supabase into
 * the strict {pattern, size} shape. Older sessions stored bare strings;
 * newer sessions store objects. Returns null when nothing is present.
 * 267: the rig builder stored {name, size} until December 2026; an object with
 * a name and no pattern is read as {pattern: name, size}.
 */
export function normaliseFliesOnCast(raw: unknown): FliesOnCast | null {
  if (!raw || typeof raw !== "object") return null;
  const out: FliesOnCast = {};
  for (const [pos, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v) continue;
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed) out[pos] = { pattern: trimmed, size: null };
    } else if (typeof v === "object") {
      const obj = v as { pattern?: unknown; name?: unknown; size?: unknown };
      const hasPattern = typeof obj.pattern === "string" && obj.pattern.trim() !== "";
      const label = hasPattern ? obj.pattern : obj.name;
      if (typeof label === "string" && label.trim()) {
        out[pos] = {
          pattern: label.trim(),
          size: typeof obj.size === "number" ? obj.size : null,
        };
      }
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** A session rod's row: its set-up as the session started. */
export interface RodStartRow {
  rod_index: number;
  style: string | null;
  line_profile: string | null;
  flies_on_cast: unknown;
  dropper_count: number | null;
}

/**
 * 281: the set-up of one rod at a moment, read from its events over its starting row.
 * Only this rod's events count (an event with no rod_index is rod 0); with `at`, only events
 * at or before it (an event with no time is left out, since when it happened is unknown).
 * For each field the newest event that carries it wins. A correction change event carries one
 * fly (fly_pattern) and no cast, so it never replaces the cast; the catch written with it does.
 */
export function setupFromEvents(
  rod: RodStartRow | null,
  events: SessionEvent[],
  rodIndex: number = 0,
  at?: string,
): CurrentSetup {
  const atMs = at ? Date.parse(at) : null;
  const newestFirst = events
    .filter((e) => ((e as any).rod_index ?? 0) === rodIndex)
    .filter((e) => {
      if (atMs === null || Number.isNaN(atMs)) return true;
      const t = eventTimeMs(e);
      return t !== null && t <= atMs;
    })
    .map((e, i) => ({ e, i }))
    .sort((a, b) => compareEventTime(a.e, b.e) || a.i - b.i)
    .map((x) => x.e)
    .reverse();

  const newest = <K extends keyof SessionEvent>(key: K): SessionEvent[K] | null => {
    for (const e of newestFirst) {
      const v = e[key];
      if (v != null && v !== "") return v;
    }
    return null;
  };

  let flies: FliesOnCast | null = null;
  for (const e of newestFirst) {
    flies = normaliseFliesOnCast(e.flies_on_cast);
    if (flies) break;
  }

  let droppers: number | null = null;
  for (const e of newestFirst) {
    const d = e.event_type === "change" ? e.change_to?.droppers : null;
    if (typeof d === "number") { droppers = d; break; }
  }

  return {
    style:         newest("style")     ?? rod?.style ?? null,
    line_type:     newest("line_type") ?? rod?.line_profile ?? null,
    flies_on_cast: flies ?? normaliseFliesOnCast(rod?.flies_on_cast ?? null),
    rig:           newest("rig"),
    retrieve:      newest("retrieve"),
    spot:          newest("spot"),
    depth_zone:    newest("depth_zone"),
    dropper_count: droppers ?? rod?.dropper_count ?? null,
  };
}

/** 281: one rod's set-up now, or at `at`. session_rods is the starting record only. */
export async function getCurrentSetup(
  sessionId: string,
  rodIndex: number = 0,
  prefetchedEvents?: SessionEvent[],
  at?: string,
): Promise<CurrentSetup> {
  const { data: rodRow, error } = await supabase
    .from("session_rods" as any)
    .select("rod_index, style, line_profile, flies_on_cast, dropper_count")
    .eq("session_id", sessionId)
    .eq("rod_index", rodIndex)
    .maybeSingle();
  // As before 281, a failed read of the starting row does not stop the diary: the events still
  // give the set-up. It is logged, not hidden.
  if (error) logEvent("error", { context: "current_setup_rod_row", message: error.message }, sessionId);
  const events = prefetchedEvents ?? (await getSessionEvents(sessionId));
  return setupFromEvents((rodRow as unknown as RodStartRow) ?? null, events, rodIndex, at);
}

/** 267: two flies are the same pattern when their names match, ignoring case and outer spaces. */
export function samePattern(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Render a FliesOnCast map (or legacy string-shape) as a single line. */
export function formatFliesOnCast(raw: unknown): string | null {
  const norm = normaliseFliesOnCast(raw);
  if (!norm) return null;
  return Object.values(norm)
    .map((f) => (f.size != null ? `${f.pattern} #${f.size}` : f.pattern))
    .join(" · ");
}

// ============================================================
// SESSION CRUD
// ============================================================

export async function createSession(session: Partial<FishingSession>) {
  const { data, error } = await supabase
    .from('fishing_sessions')
    .insert(session as any)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getSession(id: string) {
  const { data, error } = await supabase
    .from('fishing_sessions')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as unknown as FishingSession;
}

export async function getActiveSession(userId: string) {
  const { data, error } = await supabase
    .from('fishing_sessions')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as FishingSession | null;
}

export async function updateSession(id: string, updates: Partial<FishingSession>) {
  const { data, error } = await supabase
    .from('fishing_sessions')
    .update(updates as any)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function endSession(id: string, wrapUp: {
  satisfaction_score?: number;
  would_return?: boolean;
  notes?: string;
}) {
  const session = await getSession(id);
  const startTime = session.start_time ? new Date(session.start_time) : new Date(session.created_at);
  const endTime = new Date();
  const durationMinutes = Math.round((endTime.getTime() - startTime.getTime()) / 60000);

  const result = await updateSession(id, {
    ...wrapUp,
    end_time: endTime.toISOString(),
    duration_minutes: durationMinutes,
    is_active: false,
  });

  // Fire-and-forget compute summary; awaited internally so the outcome is logged
  // (per prompt 201 §1.2). Don't await here — UI must progress immediately.
  void triggerSessionSummary(id);

  // Auto-favourite the venue and log to history
  try {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (currentUser && session.venue_name) {
      const { data: venue } = await supabase
        .from('venues_new')
        .select('venue_id')
        .ilike('name', session.venue_name)
        .limit(1)
        .maybeSingle();

      // 271: a test session (fixture user or fixture venue) adds no favourite.
      const testSession = venue
        ? await loadTestFixtures().then((f) => isTestSession(f, currentUser.id, venue.venue_id)).catch(() => false)
        : false;
      if (venue && testSession) {
        await supabase.from('user_venue_history').insert({ user_id: currentUser.id, venue_id: venue.venue_id, action: 'diary' });
      } else if (venue) {
        // Upsert favourite — ignore if already exists
        await supabase
          .from('user_venue_favourites')
          .upsert(
            { user_id: currentUser.id, venue_id: venue.venue_id },
            { onConflict: 'user_id,venue_id', ignoreDuplicates: true }
          );

        // Log to venue history
        await supabase
          .from('user_venue_history')
          .insert({
            user_id: currentUser.id,
            venue_id: venue.venue_id,
            action: 'diary',
          });
      }
    }
  } catch (err) {
    console.error('Auto-favourite/history failed:', err);
    // Non-critical — don't block the session end flow
  }

  return result;
}

// ============================================================
// WEATHER POLLING
// ============================================================

export interface WeatherSnapshot {
  time: string;        // HH:MM local time
  temp: number;        // Celsius
  wind_speed: number;  // mph
  wind_dir: string;    // 16-point compass (N, NNE, NE, etc.)
  precip: number;      // mm/hr
  pressure: number;    // hPa
  humidity: number;    // %
  conditions?: string; // e.g. "overcast clouds"
}

/** Poll current weather for an active session and append to its weather_log */
export async function pollSessionWeather(sessionId: string): Promise<WeatherSnapshot | null> {
  try {
    const { data, error } = await supabase.functions.invoke('poll-session-weather', {
      body: { session_id: sessionId },
    });
    if (error) throw error;
    return data?.snapshot || null;
  } catch (err) {
    console.error('Weather poll failed:', err);
    return null;
  }
}

/** Triggers compute-session-summary and logs the outcome.
 *  Was fire-and-forget per prompt 145 — promoted to await + log per prompt 201 §1.2
 *  after that pattern hid a 100%-fail UUID/TEXT mismatch for weeks.
 *  283: resolves true when the summary was computed, false when it failed. */
export async function triggerSessionSummary(sessionId: string): Promise<boolean> {
  const t0 = performance.now();
  try {
    const { data, error } = await supabase.functions.invoke('compute-session-summary', {
      body: { session_id: sessionId },
    });
    const ms = Math.round(performance.now() - t0);
    if (error) {
      logEvent('session_summary.failed', {
        session_id: sessionId,
        ms,
        error: (error as any).message ?? String(error),
      }, sessionId);
      console.error('Session summary computation failed:', error);
      return false;
    }
    logEvent('session_summary.computed', {
      session_id: sessionId,
      ms,
      total_fish: (data as any)?.total_fish ?? null,
      weather_periods: (data as any)?.weather_periods ?? null,
    }, sessionId);
    return true;
  } catch (err) {
    logEvent('session_summary.failed', {
      session_id: sessionId,
      ms: Math.round(performance.now() - t0),
      error: (err as Error).message ?? String(err),
    }, sessionId);
    console.error('Session summary computation failed:', err);
    return false;
  }
}

export async function deleteSession(id: string) {
  const { error } = await supabase
    .from('fishing_sessions')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function listSessions(userId: string, options?: {
  venue?: string;
  limit?: number;
  offset?: number;
}) {
  let query = supabase
    .from('fishing_sessions')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .eq('is_active', false)
    .order('session_date', { ascending: false });

  if (options?.venue) query = query.eq('venue_name', options.venue);
  if (options?.limit) query = query.limit(options.limit);
  if (options?.offset) query = query.range(options.offset, options.offset + (options.limit || 20) - 1);

  const { data, error, count } = await query;
  if (error) throw error;
  return { sessions: data as unknown as FishingSession[], count: count || 0 };
}

// ============================================================
// EVENT CRUD
// ============================================================

/**
 * Normalises rig_position to the canonical lowercase water-column set.
 * Accepts UI's capitalised + multi-word labels and maps them onto
 * {point, middle, top}. UK convention treats the bob fly as the top fly,
 * so "Bob fly" maps to "top". Unknown inputs return null so the DB
 * CHECK constraint guarantees only valid values land.
 */
function normalizeRigPosition(v?: string | null): string | null {
  if (!v) return null;
  const s = String(v).trim().toLowerCase();
  switch (s) {
    case "point":
      return "point";
    case "middle":
    case "middle dropper":
      return "middle";
    case "top":
    case "top dropper":
    case "bob fly":
    case "bob":
      return "top";
    default:
      console.warn("[diaryService] Unknown rig_position:", v);
      return null;
  }
}

export async function addEvent(event: Partial<SessionEvent>) {
  // Auto-calculate sort_order
  const { count } = await supabase
    .from('session_events')
    .select('*', { count: 'exact', head: true })
    .eq('session_id', event.session_id!);

  // Prompt 235 Part B — attach a client-generated UUID so a retry after a
  // partial offline failure can't create duplicates. Server has a unique
  // index on client_event_id (nullable).
  const client_event_id = (event as any).client_event_id
    ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined);

  const normalised = {
    ...event,
    rig_position: normalizeRigPosition(event.rig_position),
    sort_order: (count || 0) + 1,
    client_event_id,
  };

  try {
    const { data, error } = await supabase
      .from('session_events')
      .insert(normalised as any)
      .select(PRECISE_EVENT_POSITIONS)
      .single();
    if (error) throw error;
    return data as unknown as SessionEvent;
  } catch (err: any) {
    // Network / offline failure → queue for later flush. Re-throw so the
    // caller's toast still surfaces, but the write is durable.
    const msg = err?.message ?? String(err);
    const isNet = (typeof navigator !== "undefined" && navigator.onLine === false)
      || /Failed to fetch|NetworkError|ERR_/i.test(msg);
    if (isNet && client_event_id && event.session_id) {
      try {
        const { enqueue } = await import("@/lib/pendingWriteQueue");
        enqueue({
          client_event_id,
          session_id: String(event.session_id),
          payload: normalised as any,
          last_error: msg,
        });
        const queueErr: any = new Error("offline_queued");
        queueErr.queued = true;
        queueErr.cause = err;
        throw queueErr;
      } catch (inner) {
        if ((inner as any)?.queued) throw inner;
        // Fall through to original error
      }
    }
    throw err;
  }
}

// 286: session_events positions are stored as `real`, and the API prints a `real` with 6
// significant digits (about 11 m of latitude). Reading them cast to float8 returns the stored
// value in full. Every read of session_events that returns a position uses this list, so a new
// reader cannot forget it. (fishing_sessions and session_trails positions are double precision
// already and need no cast.) Writes are unchanged.
export const PRECISE_EVENT_POSITIONS = '*, latitude:latitude::float8, longitude:longitude::float8';
/** 286: the same for venues_new, appended to an explicit column list. */
export const PRECISE_VENUE_POSITIONS = 'latitude:latitude::float8, longitude:longitude::float8';

export async function getSessionEvents(sessionId: string) {
  const { data, error } = await supabase
    .from('session_events')
    .select(PRECISE_EVENT_POSITIONS)
    .eq('session_id', sessionId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data as unknown as SessionEvent[];
}

export async function updateEvent(id: string, updates: Partial<SessionEvent>) {
  const { data, error } = await supabase
    .from('session_events')
    .update(updates as any)
    .eq('id', id)
    .select(PRECISE_EVENT_POSITIONS)
    .single();
  if (error) throw error;
  return data;
}

export async function deleteEvent(id: string) {
  const { error } = await supabase
    .from('session_events')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// ============================================================
// SESSION TRAIL (GPS track) — prompt 217
// ============================================================

export interface TrailPoint {
  timestamp: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

// 282: PostgREST returns at most 1,000 rows per request, so read in pages; an error throws
// (an empty list would read as "no GPS track").
export const TRAIL_PAGE_SIZE = 1000;
export const TRAIL_MAX_PAGES = 20;

export async function getSessionTrail(sessionId: string): Promise<TrailPoint[]> {
  const rows: any[] = [];
  for (let page = 0; ; page++) {
    if (page >= TRAIL_MAX_PAGES) {
      logEvent('trail.read_capped', { session_id: sessionId, points: rows.length }, sessionId);
      break;
    }
    const from = page * TRAIL_PAGE_SIZE;
    const { data, error } = await supabase
      .from('session_trails')
      .select('timestamp, latitude, longitude, accuracy, sort_order')
      .eq('session_id', sessionId)
      .order('sort_order', { ascending: true })
      .order('timestamp', { ascending: true })
      .range(from, from + TRAIL_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < TRAIL_PAGE_SIZE) break;
  }
  return rows
    .filter((r: any) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && typeof r.timestamp === 'string')
    .map((r: any) => ({
      timestamp: r.timestamp,
      latitude: r.latitude,
      longitude: r.longitude,
      accuracy: r.accuracy ?? null,
    }));
}

// ============================================================
// SESSION STATS (calculated from events)
// ============================================================

export function calculateSessionStats(events: SessionEvent[]) {
  const catches = events.filter(e => e.event_type === 'catch');
  const blanks = events.filter(e => e.event_type === 'blank');
  const changes = events.filter(e => e.event_type === 'change');
  const losts = events.filter(e => e.event_type === 'got_away');

  const totalFish = catches.length;
  const species = catches.reduce((acc, c) => {
    if (c.species) acc[c.species] = (acc[c.species] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const flies = catches.reduce((acc, c) => {
    if (c.fly_pattern) acc[c.fly_pattern] = (acc[c.fly_pattern] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const styles = catches.reduce((acc, c) => {
    if (c.style) acc[c.style] = (acc[c.style] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const bestFly = Object.entries(flies).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const bestStyle = Object.entries(styles).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  return {
    totalFish,
    totalBlanks: blanks.length,
    totalChanges: changes.length,
    totalLost: losts.length,
    species,
    flies,
    styles,
    bestFly,
    bestStyle,
  };
}

// ============================================================
// REFERENCE DATA LOOKUPS (for technique tree)
// ============================================================

export async function getRefFlies(options?: { waterType?: string; topCategory?: string }) {
  // v2 flies schema: name, category, sub_category, hook_size_min/max (int), colours (jsonb[])
  // waterType is no longer a flies-table column; filtering by water type is now handled
  // via the fly_water_types join table (out of scope for this picker — return all flies).
  let query = supabase.from('flies').select('name, category, sub_category, hook_size_min, hook_size_max');
  if (options?.topCategory) query = query.eq('category', options.topCategory);
  const { data, error } = await query.order('name');
  if (error) throw error;
  // Map to legacy-shaped objects so callers don't have to change yet.
  return (data ?? []).map((f) => ({
    pattern_name: f.name,
    top_category: f.category,
    sub_category: f.sub_category,
    hook_size_min: f.hook_size_min != null ? String(f.hook_size_min) : null,
    hook_size_max: f.hook_size_max != null ? String(f.hook_size_max) : null,
    water_type: null as string | null,
  }));
}

export async function getRefRigs(options?: { style?: string; waterType?: string }) {
  let query = supabase.from('rigs').select('rig_name, water_type, style, flies_on_rig, depth_zone');
  if (options?.style) query = query.eq('style', options.style);
  if (options?.waterType) query = query.eq('water_type', options.waterType);
  const { data, error } = await query.order('rig_name');
  if (error) throw error;
  return data;
}

export async function getRefRetrieves(options?: { style?: string }) {
  let query = supabase.from('retrieves').select('retrieve_name, water_type, style, pace, depth_zone');
  if (options?.style) query = query.eq('style', options.style);
  const { data, error } = await query.order('retrieve_name');
  if (error) throw error;
  return data;
}

export async function getRefLines() {
  const { data, error } = await supabase
    .from('lines')
    .select('line_type_code, line_family, buoyancy, sink_rate_ips, friendly_name')
    .order('line_family');
  if (error) throw error;
  return data;
}

export async function getVenueSpots(venueName: string) {
  const { data, error } = await supabase
    .from('venue_spots')
    .select('spot_name, access_type, notes')
    .eq('venue_name', venueName)
    .order('spot_name');
  if (error) throw error;
  return data;
}

export async function getRefHookSizes() {
  const { data, error } = await supabase
    .from('hook_sizes')
    .select('hook_size')
    .order('hook_size');
  if (error) throw error;
  return data;
}

// ============================================================
// DEPTH ZONE NORMALISATION
// ============================================================

const DEPTH_ZONE_MAP: Record<string, string> = {
  'Surface': 'Surface',
  'Upper': 'Upper',
  'Upper water': 'Upper',
  'Upper to mid': 'Upper to mid',
  'Upper to mid water': 'Upper to mid',
  'Mid': 'Mid',
  'Mid to upper': 'Upper to mid',
  'Mid to near-bottom': 'Mid to deep',
  'Mid to bottom': 'Mid to deep',
  'Mid to deep': 'Mid to deep',
  'Near-bottom': 'Deep/Near bottom',
  'Near bottom': 'Deep/Near bottom',
  'Bottom': 'Bottom',
  'Fixed depth': 'Variable/All depths',
  'Fixed stepped depths': 'Variable/All depths',
  'Variable': 'Variable/All depths',
  'Top to bottom': 'Variable/All depths',
  'Surface and mid': 'Upper to mid',
  'Surface to bottom': 'Variable/All depths',
  'Surface to Mid': 'Upper to mid',
};

export const NORMALISED_DEPTH_ZONES = [
  'Surface',
  'Upper',
  'Upper to mid',
  'Mid',
  'Mid to deep',
  'Deep/Near bottom',
  'Bottom',
  'Variable/All depths',
];

export function normaliseDepthZone(raw: string): string {
  return DEPTH_ZONE_MAP[raw] || raw;
}

// ============================================================
// SPECIES & WEIGHT/LENGTH
// ============================================================

export const SPECIES_LIST = [
  'Rainbow',
  'Brown',
  'Brook',
  'Tiger',
  'Blue',
  'Grayling',
  'Other',
];

export const DEFAULT_SPECIES: Record<string, string> = {
  stillwater: 'Rainbow',
  river: 'Brown',
};

export function convertLengthToWeight(lengthInches: number, species: string): { lb: number; oz: number } {
  const lengthMm = lengthInches * 25.4;
  const k = species === 'Brown' ? 1.0 : 1.1;
  const weightGrams = (k * Math.pow(lengthMm, 3)) / 100000;
  const weightOzTotal = weightGrams / 28.3495;
  const lb = Math.floor(weightOzTotal / 16);
  const oz = Math.round(weightOzTotal % 16);
  return { lb, oz };
}

export function formatWeight(lb: number, oz: number): string {
  if (lb === 0 && oz === 0) return '';
  if (lb === 0) return `${oz}oz`;
  if (oz === 0) return `${lb}lb`;
  return `${lb}lb ${oz}oz`;
}

// ============================================================
// STYLES (9 top-level fishing styles)
// ============================================================

export const FISHING_STYLES = [
  'Buzzer',
  'Dry',
  'Dry-Dropper',
  'Euro Nymph',
  'Lure',
  'Lure + Nymph',
  'Nymph',
  'Nymph/Buzzer',
  'Wet',
];

// ============================================================
// FRIENDLY LINE NAMES (9 user-facing groups)
// ============================================================

export const FRIENDLY_LINE_NAMES = [
  'Floating',
  'Midge Tip',
  'Intermediate',
  'Di-3',
  'Di-5',
  'Di-6',
  'Di-7',
  'Fast Sink',
  'Shooting Head',
  'Switch Sink-Tip',
  'Euro Mono',
];
