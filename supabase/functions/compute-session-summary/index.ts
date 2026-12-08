import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser, forbiddenResponse } from "../_shared/user_auth.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { summariseSession, fallbackWeatherFromEvents } from "./allocation.ts";
import { loadTestFixtures, isTestSession, type TestFixtures } from "../_shared/test_fixtures.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ===== INLINE ANGLER STATS COMPUTATION =====

async function computeAnglerStatsInline(supabase: any, userId: string, venueId: string) {
  const { data: summaries } = await supabase
    .from('session_summaries')
    .select('total_fish, session_hours, weather_periods, session_date')
    .eq('user_id', userId)
    .eq('venue_id', venueId)

  if (!summaries || summaries.length === 0) return

  const totalSessions = summaries.length
  const totalFish = summaries.reduce((sum: number, s: any) => sum + (s.total_fish || 0), 0)
  const totalHours = summaries.reduce((sum: number, s: any) => sum + (s.session_hours || 0), 0)
  const catchRate = Math.round((totalFish / totalSessions) * 100) / 100
  const fishPerHour = totalHours > 0 ? Math.round((totalFish / totalHours) * 100) / 100 : 0
  const lastSessionDate = summaries.reduce((latest: string, s: any) =>
    s.session_date > latest ? s.session_date : latest, summaries[0].session_date)

  // Aggregate technique stats at the style level
  const techAccum: Record<string, { minutes: number, catches: number, sessionDates: Set<string> }> = {}
  let totalMinutes = 0
  let totalCatches = 0

  for (const summary of summaries) {
    for (const period of (summary.weather_periods || [])) {
      for (const tech of (period.techniques || [])) {
        const key = tech.technique || 'Unknown'
        if (!techAccum[key]) techAccum[key] = { minutes: 0, catches: 0, sessionDates: new Set() }
        techAccum[key].minutes += tech.minutes || 0
        techAccum[key].catches += tech.catches || 0
        techAccum[key].sessionDates.add(summary.session_date)
        totalMinutes += tech.minutes || 0
        totalCatches += tech.catches || 0
      }
    }
  }

  const techniqueStats: Record<string, any> = {}
  for (const [key, val] of Object.entries(techAccum)) {
    const effortPct = totalMinutes > 0 ? val.minutes / totalMinutes : 0
    const catchPct = totalCatches > 0 ? val.catches / totalCatches : 0
    techniqueStats[key] = {
      effort_pct: Math.round(effortPct * 100) / 100,
      catch_pct: Math.round(catchPct * 100) / 100,
      effectiveness: effortPct > 0 ? Math.round((catchPct / effortPct) * 100) / 100 : 0,
      sessions: val.sessionDates.size,
    }
  }

  // Upsert angler_venue_stats
  await supabase
    .from('angler_venue_stats')
    .upsert({
      user_id: userId,
      venue_id: venueId,
      total_sessions: totalSessions,
      total_fish: totalFish,
      total_hours: Math.round(totalHours * 10) / 10,
      catch_rate: catchRate,
      fish_per_hour: fishPerHour,
      technique_stats: techniqueStats,
      last_session_date: lastSessionDate,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,venue_id' })

  // Update general_ability using venue mean
  const { data: venueStats } = await supabase
    .from('venue_stats')
    .select('mean_catch_rate')
    .eq('venue_id', venueId)
    .maybeSingle()

  if (venueStats?.mean_catch_rate && venueStats.mean_catch_rate > 0) {
    await supabase
      .from('angler_venue_stats')
      .update({ general_ability: Math.round((catchRate / venueStats.mean_catch_rate) * 100) / 100 })
      .eq('user_id', userId)
      .eq('venue_id', venueId)
  }
}

// ===== INLINE VENUE STATS COMPUTATION =====

async function computeVenueStatsInline(supabase: any, venueId: string, fixtures: TestFixtures) {
  // 271: a fixture venue has no figures, and fixture users' sessions count at no venue.
  if (fixtures.venues.has(venueId)) return
  const { data: allSummaries } = await supabase
    .from('session_summaries')
    .select('user_id, session_date')
    .eq('venue_id', venueId)
  const summaries = (allSummaries || []).filter((s: any) => !fixtures.users.has(s.user_id))

  const totalSessions = summaries?.length || 0
  // 275: a summary with no owner is never counted as an angler.
  const uniqueAnglers = new Set((summaries || []).filter((s: any) => s.user_id).map((s: any) => s.user_id)).size
  const dates = (summaries?.map((s: any) => s.session_date) || []).sort()
  const diaryDateRange = dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : null

  // Mean catch rate from qualified anglers (>= 3 sessions)
  const { data: anglerStats } = await supabase
    .from('angler_venue_stats')
    .select('catch_rate, fish_per_hour, user_id')
    .eq('venue_id', venueId)
    .gte('total_sessions', 3)

  const realAnglerStats = (anglerStats || []).filter((a: any) => !fixtures.users.has(a.user_id))
  const qualifiedRates = realAnglerStats.map((a: any) => a.catch_rate).filter((r: any) => r !== null && r !== undefined)
  const meanCatchRate = qualifiedRates.length > 0
    ? Math.round(qualifiedRates.reduce((a: number, b: number) => a + b, 0) / qualifiedRates.length * 100) / 100
    : null

  const qualifiedFPH = realAnglerStats.map((a: any) => a.fish_per_hour).filter((r: any) => r !== null && r !== undefined)
  const meanFishPerHour = qualifiedFPH.length > 0
    ? Math.round(qualifiedFPH.reduce((a: number, b: number) => a + b, 0) / qualifiedFPH.length * 100) / 100
    : null

  // Upsert venue_stats
  await supabase
    .from('venue_stats')
    .upsert({
      venue_id: venueId,
      total_diary_sessions: totalSessions,
      total_anglers: uniqueAnglers,
      mean_catch_rate: meanCatchRate,
      mean_fish_per_hour: meanFishPerHour,
      diary_date_range: diaryDateRange,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'venue_id' })

  // Update general_ability on ALL angler_venue_stats for this venue
  if (meanCatchRate && meanCatchRate > 0) {
    const { data: allAnglerStats } = await supabase
      .from('angler_venue_stats')
      .select('user_id, catch_rate')
      .eq('venue_id', venueId)

    for (const stat of (allAnglerStats || [])) {
      if (stat.catch_rate !== null && stat.catch_rate !== undefined) {
        await supabase
          .from('angler_venue_stats')
          .update({ general_ability: Math.round((stat.catch_rate / meanCatchRate) * 100) / 100 })
          .eq('user_id', stat.user_id)
          .eq('venue_id', venueId)
      }
    }
  }

  return { totalSessions, uniqueAnglers, meanCatchRate }
}

// ===== MAIN HANDLER =====

// 269: a practice session counts toward no venue.
function isPracticeVenue(name: string | null | undefined): boolean {
  const vn = (name ?? '').trim().toLowerCase()
  return vn === 'home' || vn.startsWith('home (') || vn.startsWith('__home__')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Per prompt 201 §2.2: dual-path auth.
    // Path A — admin (backfill / ops): bypass user-ownership check below.
    // Path B — regular user: standard requireUser gate.
    let user: { id: string; email?: string } | null = null;
    let isAdmin = false;
    const admin = await requireAdmin(req);
    if (admin.ok) {
      isAdmin = true;
    } else {
      const userAuth = await requireUser(req, corsHeaders);
      if (userAuth.error) return userAuth.error;
      user = userAuth.user;
    }

    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    )

    const { session_id } = await req.json()
    if (!session_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'session_id is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 1. Fetch session
    const { data: session, error: sessErr } = await supabase
      .from('fishing_sessions')
      .select('*')
      .eq('id', session_id)
      .single()

    if (sessErr || !session) {
      return new Response(
        JSON.stringify({ success: false, error: `Session not found: ${sessErr?.message || 'no data'}` }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verify session ownership before running expensive compute (skip for admin path).
    if (!isAdmin && (session as any).user_id && (session as any).user_id !== user!.id) {
      return forbiddenResponse('Forbidden — session not yours', corsHeaders);
    }

    // 2. Fetch events ordered by time
    const { data: events, error: eventsErr } = await supabase
      .from('session_events')
      .select('*')
      .eq('session_id', session_id)
      // 274: a passport event may have no time; those sort last, in sort_order.
      .order('event_time', { ascending: true, nullsFirst: false })
      .order('sort_order', { ascending: true })

    if (eventsErr) {
      return new Response(
        JSON.stringify({ success: false, error: `Events fetch failed: ${eventsErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 269: Home is practice (owner, 2026-12-07; as master's pull_diary SKIP_VENUES). It counts toward
    // no venue, so no venue-relative summary is written for it.
    const isPractice = isPracticeVenue(session.venue_name)
    if (isPractice) {
      console.log(`[compute-session-summary] Practice session ${session_id} (venue_name="${session.venue_name}"); no venue stats`)
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    // 3. Look up venue_id from session_venue_map, then fallback to venues_new
    const { data: venueMap } = await supabase
      .from('session_venue_map')
      .select('venue_id')
      .eq('session_venue_name', session.venue_name)
      .limit(1)
      .maybeSingle()

    let venueId = venueMap?.venue_id || null

    if (!venueId) {
      const { data: venueRow } = await supabase
        .from('venues_new')
        .select('venue_id')
        .ilike('name', session.venue_name || '')
        .limit(1)
        .maybeSingle()
      venueId = venueRow?.venue_id || null
    }

    // 269: no "home water" fallback; a name that matches no venue counts toward no venue.
    if (!venueId) {
      // Genuinely venue-less session — skip venue-relative stats and resolve cleanly.
      console.log(`[compute-session-summary] No venue match for session ${session_id} (venue_name="${session.venue_name}"); skipping venue-relative stats`)
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    const venue = { id: venueId }

    // 4–5. Segment weather_log into weather periods and allocate events to them (allocation.ts)
    const { weatherPeriods, totalFish: allocatedFish, setupChanges, weatherLog } = summariseSession(session, events || [])

    // 270 guard: every catch event is counted.
    const catchCount = (events || []).filter((e: any) => e.event_type === 'catch').length
    let totalFish = allocatedFish
    if (allocatedFish !== catchCount) {
      console.error(`[compute-session-summary] catch count mismatch for session ${session_id}: allocated ${allocatedFish}, catch events ${catchCount}; writing ${catchCount}`)
      totalFish = catchCount
    }

    // 6. Apply fallback weather from events if no weather_log
    if (weatherLog.length === 0) {
      const fb = fallbackWeatherFromEvents(events || [])
      for (const wp of weatherPeriods) {
        if (wp.weather.temp === null) {
          wp.weather = fb
          wp.weather_confidence = 'event_fallback'
        }
      }
    }

    // 7. Compute session totals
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

    // 8. UPSERT into session_summaries
    const summaryRow = {
      session_id: session_id,
      user_id: session.user_id,
      venue_id: venue.id,
      session_date: session.session_date,
      session_hours: sessionHours,
      total_fish: totalFish,
      fish_per_hour: fishPerHour,
      blanked: totalFish === 0,
      weather_periods: weatherPeriods,
      setup_changes_count: setupChanges.length,
      setup_change_log: setupChanges,
      is_private: false,
      blank_confidence: (events || []).find((e: any) => e.event_type === 'blank')?.blank_confidence || null,
      satisfaction_score: session.satisfaction_score || null,
    }

    const { data: upserted, error: upsertErr } = await supabase
      .from('session_summaries')
      .upsert(summaryRow, { onConflict: 'session_id' })
      .select('id')
      .single()

    if (upsertErr) {
      return new Response(
        JSON.stringify({ success: false, error: `Upsert failed: ${upsertErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 9. CASCADE: recompute angler stats for this user + venue
    // 271: a test session keeps its own summary row but touches no shared figure.
    const fixtures = await loadTestFixtures(supabase)
    if (isTestSession(fixtures, session.user_id, venue.id)) {
      console.log(`[compute-session-summary] Test session ${session_id}; angler and venue stats skipped`)
      return new Response(
        JSON.stringify({ success: true, summary_id: upserted?.id, weather_periods: weatherPeriods.length, total_fish: totalFish, test_session: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    await computeAnglerStatsInline(supabase, session.user_id, venue.id)

    // 10. CASCADE: recompute venue stats
    await computeVenueStatsInline(supabase, venue.id, fixtures)

    return new Response(
      JSON.stringify({
        success: true,
        summary_id: upserted?.id,
        weather_periods: weatherPeriods.length,
        total_fish: totalFish,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: unknown) {
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    return new Response(
      JSON.stringify({ success: false, error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
