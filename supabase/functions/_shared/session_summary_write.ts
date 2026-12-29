// Prompt 278 — the one path that writes (or removes) a session's summary, used by
// compute-session-summary and batch-recompute. No Deno or network use of its own: the caller
// passes the service-role client, so the project's tests import this file directly.
//
// Rules:
//  - a session that resolves to a venue gets its summary upserted there;
//  - a session that resolves to Home or to no venue has no summary: an existing one is deleted;
//  - the venue a session left is refreshed as well as the venue it joined;
//  - figures themselves are computed in SQL (recompute_angler_venue_stats / recompute_venue_stats),
//    which also runs from a trigger on session_summaries, so a session delete refreshes them too.
import { summariseSession, fallbackWeatherFromEvents } from "./session_allocation.ts";
import { pickUsableVenue } from './venue_visibility.ts'
import { isTestSession, type TestFixtures } from "./test_fixtures.ts";

// 269: a practice session counts toward no venue.
export function isPracticeVenue(name: string | null | undefined): boolean {
  const vn = (name ?? '').trim().toLowerCase()
  return vn === 'home' || vn.startsWith('home (') || vn.startsWith('__home__')
}

export interface FigurePair { userId: string | null; venueId: string }

export interface SummaryWriteResult {
  status: 'written' | 'practice' | 'no_venue'
  venueId: string | null
  userId: string | null
  /** The venue the session's summary sat at before this call, when there was one. */
  oldVenueId: string | null
  /** True when an existing summary was removed because the session is no longer at a venue. */
  summaryDeleted: boolean
  summaryId?: string
  totalFish: number
  weatherPeriods: number
  testSession: boolean
  /** User + venue pairs whose figures must be refreshed (new venue first, then the one left). */
  affected: FigurePair[]
}

// deno-lint-ignore no-explicit-any
async function resolveVenueId(supabase: any, venueName: string | null | undefined, userId: string | null | undefined): Promise<string | null> {
  // session_venue_map first, then a case-insensitive name match in venues_new.
  const { data: venueMap } = await supabase
    .from('session_venue_map')
    .select('venue_id')
    .eq('session_venue_name', venueName)
    .limit(1)
    .maybeSingle()
  if (venueMap?.venue_id) return venueMap.venue_id
  // 296: a listed venue, else a provisional one this angler asked for; never someone else's.
  const { data: venueRows } = await supabase
    .from('venues_new')
    .select('venue_id, lifecycle')
    .ilike('name', venueName || '')
    .limit(10)
  const venueRow = await pickUsableVenue(supabase, venueRows, userId)
  // 269: no "home water" fallback; a name that matches no venue counts toward no venue.
  return venueRow?.venue_id || null
}

/** Write or remove the summary of one session row. Throws on a read or write failure. */
// deno-lint-ignore no-explicit-any
export async function writeSessionSummary(supabase: any, session: any, fixtures: TestFixtures): Promise<SummaryWriteResult> {
  const sessionId: string = session.id

  // 278 Task 1.1: where the summary sits now, before anything is written.
  const { data: existing, error: existingErr } = await supabase
    .from('session_summaries')
    .select('id, venue_id, user_id')
    .eq('session_id', sessionId)
    .maybeSingle()
  if (existingErr) throw new Error(`Summary read failed: ${existingErr.message}`)
  const oldVenueId: string | null = existing?.venue_id ?? null
  const oldUserId: string | null = existing?.user_id ?? null

  const practice = isPracticeVenue(session.venue_name)
  const venueId = practice ? null : await resolveVenueId(supabase, session.venue_name, session.user_id)

  const affected: FigurePair[] = []
  const add = (userId: string | null, vId: string | null) => {
    if (!vId) return
    // 271: a test session touches no shared figure.
    if (isTestSession(fixtures, userId, vId)) return
    if (!affected.some((p) => p.userId === userId && p.venueId === vId)) affected.push({ userId, venueId: vId })
  }

  if (!venueId) {
    // 278 Task 1.2: a summary at a venue the session is no longer at is wrong.
    let summaryDeleted = false
    if (existing) {
      const { error: delErr } = await supabase.from('session_summaries').delete().eq('session_id', sessionId)
      if (delErr) throw new Error(`Summary delete failed: ${delErr.message}`)
      summaryDeleted = true
      add(oldUserId, oldVenueId)
    }
    return {
      status: practice ? 'practice' : 'no_venue', venueId: null, userId: session.user_id ?? null,
      oldVenueId, summaryDeleted, totalFish: 0, weatherPeriods: 0, testSession: false, affected,
    }
  }

  const { data: allEvents, error: eventsErr } = await supabase
    .from('session_events')
    .select('*')
    .eq('session_id', sessionId)
    // An event may have no recorded time (e.g. placed by hand); those sort last, in sort_order.
    .order('event_time', { ascending: true, nullsFirst: false })
    .order('sort_order', { ascending: true })
  if (eventsErr) throw new Error(`Events fetch failed: ${eventsErr.message}`)

  // Tips never feed allocation, totals, setup changes or fallback weather.
  const events = (allEvents || []).filter((e: any) => e.event_type !== 'tip')

  // Segment weather_log into weather periods and allocate events to them (session_allocation.ts)
  const { weatherPeriods, totalFish: allocatedFish, setupChanges, weatherLog } = summariseSession(session, events || [])

  // 270 guard: every catch event is counted.
  // deno-lint-ignore no-explicit-any
  const catchCount = (events || []).filter((e: any) => e.event_type === 'catch').length
  let totalFish = allocatedFish
  if (allocatedFish !== catchCount) {
    console.error(`[session-summary] catch count mismatch for session ${sessionId}: allocated ${allocatedFish}, catch events ${catchCount}; writing ${catchCount}`)
    totalFish = catchCount
  }

  // Fallback weather from events if no weather_log
  if (weatherLog.length === 0) {
    const fb = fallbackWeatherFromEvents(events || [])
    for (const wp of weatherPeriods) {
      if (wp.weather.temp === null) {
        wp.weather = fb
        wp.weather_confidence = 'event_fallback'
      }
    }
  }

  let sessionHours: number | null = null
  if (session.duration_minutes) {
    sessionHours = Math.round((session.duration_minutes / 60) * 100) / 100
  } else if (session.start_time && session.end_time) {
    sessionHours = Math.round(
      ((new Date(session.end_time).getTime() - new Date(session.start_time).getTime()) / 3600000) * 100
    ) / 100
  }
  const fishPerHour = sessionHours && sessionHours > 0
    ? Math.round((totalFish / sessionHours) * 100) / 100
    : 0

  const summaryRow = {
    session_id: sessionId,
    user_id: session.user_id,
    venue_id: venueId,
    session_date: session.session_date,
    session_hours: sessionHours,
    total_fish: totalFish,
    fish_per_hour: fishPerHour,
    blanked: totalFish === 0,
    weather_periods: weatherPeriods,
    setup_changes_count: setupChanges.length,
    setup_change_log: setupChanges,
    is_private: false,
    // deno-lint-ignore no-explicit-any
    blank_confidence: (events || []).find((e: any) => e.event_type === 'blank')?.blank_confidence || null,
    satisfaction_score: session.satisfaction_score || null,
  }

  const { data: upserted, error: upsertErr } = await supabase
    .from('session_summaries')
    .upsert(summaryRow, { onConflict: 'session_id' })
    .select('id')
    .single()
  if (upsertErr) throw new Error(`Upsert failed: ${upsertErr.message}`)

  add(session.user_id ?? null, venueId)
  // 278 Task 1.3: the venue (or owner) the summary left.
  if (existing && (oldVenueId !== venueId || oldUserId !== (session.user_id ?? null))) add(oldUserId, oldVenueId)

  return {
    status: 'written', venueId, userId: session.user_id ?? null, oldVenueId, summaryDeleted: false,
    summaryId: upserted?.id, totalFish, weatherPeriods: weatherPeriods.length,
    testSession: isTestSession(fixtures, session.user_id, venueId), affected,
  }
}

export interface FigureRefreshResult {
  anglerUpdated: number; anglerFailed: number; venueUpdated: number; venueFailed: number
}

/** Angler figures for every pair, then venue figures for every venue (the SQL applies 271 and 278). */
// deno-lint-ignore no-explicit-any
export async function refreshFigures(supabase: any, pairs: FigurePair[]): Promise<FigureRefreshResult> {
  const out: FigureRefreshResult = { anglerUpdated: 0, anglerFailed: 0, venueUpdated: 0, venueFailed: 0 }
  const seen = new Set<string>()
  const venues = new Set<string>()
  for (const p of pairs) {
    venues.add(p.venueId)
    if (!p.userId) continue
    const key = `${p.userId}|${p.venueId}`
    if (seen.has(key)) continue
    seen.add(key)
    const { error } = await supabase.rpc('recompute_angler_venue_stats', { p_user: p.userId, p_venue: p.venueId })
    if (error) {
      out.anglerFailed++
      console.error(`Angler stats failed for ${p.userId}/${p.venueId}: ${error.message}`)
    } else out.anglerUpdated++
  }
  for (const venueId of venues) {
    const { error } = await supabase.rpc('recompute_venue_stats', { p_venue: venueId })
    if (error) {
      out.venueFailed++
      console.error(`Venue stats failed for ${venueId}: ${error.message}`)
    } else out.venueUpdated++
  }
  return out
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const MAX_SESSION_IDS = 200

/** 278 Task 4: the `session_ids` body field of batch-recompute. */
export function parseSessionIds(raw: unknown):
  | { ok: true; given: false }
  | { ok: true; given: true; ids: string[]; requested: number; invalid: string[] }
  | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, given: false }
  if (!Array.isArray(raw) || !raw.every((x) => typeof x === 'string')) {
    return { ok: false, error: 'session_ids must be an array of strings' }
  }
  const unique = Array.from(new Set((raw as string[]).map((s) => s.trim())))
  const taken = unique.slice(0, Math.min(unique.length, MAX_SESSION_IDS))
  return {
    ok: true, given: true, requested: unique.length,
    ids: taken.filter((s) => UUID.test(s)),
    invalid: taken.filter((s) => !UUID.test(s)),
  }
}
