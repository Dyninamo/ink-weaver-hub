import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { loadTestFixtures } from "../_shared/test_fixtures.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// 274/278: the summary write is _shared/session_summary_write.ts, the same code as
// compute-session-summary, so a rebuild writes the same summary as the live path and the figures
// follow a session that moved (the figure maths itself is in SQL).
import { writeSessionSummary, refreshFigures, parseSessionIds, type FigurePair } from "../_shared/session_summary_write.ts";

// ===== MAIN HANDLER =====

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Prompt 246 — admin only (X-Admin-Secret or an admin's JWT).
  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    )

    let body: any = {}
    try { body = await req.json() } catch { /* empty body ok */ }

    const dryRun = body.dry_run === true
    const batchSize = Math.min(Math.max(body.batch_size || 50, 1), 200)
    const venueFilter = body.venue_name || null

    // 278 Task 4: redo exactly the named sessions, whether or not they have a summary.
    const named = parseSessionIds(body.session_ids)
    if (!named.ok) {
      return new Response(JSON.stringify({ success: false, error: named.error }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    if (named.given) {
      const errors: { session_id: string, error_message: string }[] =
        named.invalid.map((id) => ({ session_id: id, error_message: 'Not a session id' }))
      // deno-lint-ignore no-explicit-any
      const found = new Map<string, any>()
      for (let i = 0; i < named.ids.length; i += 100) {
        const { data, error } = await supabase.from('fishing_sessions').select('*').in('id', named.ids.slice(i, i + 100))
        if (error) throw new Error(`fishing_sessions: ${error.message}`)
        for (const row of data || []) found.set(row.id, row)
      }
      for (const id of named.ids) {
        if (!found.has(id.toLowerCase()) && !found.has(id)) errors.push({ session_id: id, error_message: 'Session not found' })
      }
      const taken = named.ids.length + named.invalid.length
      const base = { session_ids: true, requested: named.requested, taken, not_taken: named.requested - taken }
      if (dryRun) {
        return new Response(JSON.stringify({ dry_run: true, ...base, found: found.size, errors }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
      const fixtures = await loadTestFixtures(supabase)
      const affected: FigurePair[] = []
      let processed = 0, skippedNoVenue = 0, skippedNoOwner = 0, summariesDeleted = 0, totalFishAll = 0
      for (const session of found.values()) {
        // 275: a session with no owner (a passport return) has no summary and reaches no shared figure.
        if (!session.user_id) { skippedNoOwner++; continue }
        try {
          const result = await writeSessionSummary(supabase, session, fixtures)
          affected.push(...result.affected)
          if (result.summaryDeleted) summariesDeleted++
          if (result.status !== 'written') { skippedNoVenue++; continue }
          processed++
          if (!result.testSession) totalFishAll += result.totalFish
        } catch (err: any) {
          errors.push({ session_id: session.id, error_message: err.message || String(err) })
        }
      }
      const figures = await refreshFigures(supabase, affected)
      return new Response(
        JSON.stringify({
          success: true, ...base,
          processed, failed: errors.length,
          skipped_no_venue: skippedNoVenue, skipped_no_owner: skippedNoOwner,
          summaries_deleted: summariesDeleted, remaining: 0, total_fish: totalFishAll, errors,
          angler_stats_updated: figures.anglerUpdated, angler_stats_failed: figures.anglerFailed,
          venue_stats_updated: figures.venueUpdated, venue_stats_failed: figures.venueFailed,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Count total completed sessions
    let totalQuery = supabase
      .from('fishing_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', false)
      // 275: passport returns have no owner and no summary; they stay out of shared figures (phase 5 moves them out of fishing_sessions).
      .not('user_id', 'is', null)

    if (venueFilter) totalQuery = totalQuery.eq('venue_name', venueFilter)
    const { count: totalCompleted } = await totalQuery

    // Fetch candidate sessions (already limited to 1000)
    let sessionsQuery = supabase
      .from('fishing_sessions')
      .select('id, venue_name, session_date, user_id')
      .eq('is_active', false)
      // 275: passport returns have no owner and no summary; they stay out of shared figures (phase 5 moves them out of fishing_sessions).
      .not('user_id', 'is', null)
      .order('session_date', { ascending: true })
      .limit(1000)

    if (venueFilter) sessionsQuery = sessionsQuery.eq('venue_name', venueFilter)
    const { data: allSessions } = await sessionsQuery

    // Check only candidate IDs against session_summaries (chunked to avoid URL limits)
    const candidateIds = (allSessions || []).map((s: any) => s.id)
    const existingIds = new Set<string>()
    for (let i = 0; i < candidateIds.length; i += 200) {
      const chunk = candidateIds.slice(i, i + 200)
      const { data: existing } = await supabase
        .from('session_summaries')
        .select('session_id')
        .in('session_id', chunk)
      if (existing) {
        for (const row of existing) existingIds.add(row.session_id)
      }
    }

    const needCompute = (allSessions || []).filter((s: any) => !existingIds.has(s.id))

    if (dryRun) {
      // Breakdown by venue
      const byVenue: Record<string, number> = {}
      for (const s of needCompute) {
        byVenue[s.venue_name] = (byVenue[s.venue_name] || 0) + 1
      }

      return new Response(
        JSON.stringify({
          dry_run: true,
          total_completed: totalCompleted || 0,
          already_computed: existingIds.size,
          needs_compute: needCompute.length,
          skipped_no_owner: 0,
          by_venue: byVenue,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Venue resolution and the summary write are in _shared/session_summary_write.ts
    // (session_venue_map → venues_new ilike; no home fallback, 269). Sessions with no venue are soft-skipped.

    // Process batch
    const batch = needCompute.slice(0, batchSize)
    const errors: { session_id: string, error_message: string }[] = []
    let totalFishAll = 0
    let skippedNoVenue = 0
    let skippedNoOwner = 0
    const affected: FigurePair[] = []
    // 271: a test session keeps its own summary row but touches no shared figure.
    const fixtures = await loadTestFixtures(supabase)

    for (const sess of batch) {
      try {
        const { data: session, error: sessErr } = await supabase
          .from('fishing_sessions')
          .select('*')
          .eq('id', sess.id)
          .single()
        if (sessErr || !session) throw new Error(`Session not found: ${sessErr?.message || 'no data'}`)
        // 275: belt and braces; a session with no owner never reaches the shared figures.
        if (!session.user_id) {
          skippedNoOwner++
          continue
        }
        const result = await writeSessionSummary(supabase, session, fixtures)
        affected.push(...result.affected)
        if (result.status !== 'written') {
          skippedNoVenue++
          continue
        }
        if (result.testSession) continue
        totalFishAll += result.totalFish
      } catch (err: any) {
        errors.push({ session_id: sess.id, error_message: err.message || String(err) })
      }
    }

    // Cascade: angler stats, then venue stats (SQL; 278)
    const figures = await refreshFigures(supabase, affected)
    const anglerStatsUpdated = figures.anglerUpdated
    const anglerStatsFailed = figures.anglerFailed
    const venueStatsUpdated = figures.venueUpdated
    const venueStatsFailed = figures.venueFailed

    const remaining = needCompute.length - batch.length

    return new Response(
      JSON.stringify({
        success: true,
        processed: batch.length - errors.length - skippedNoVenue - skippedNoOwner,
        failed: errors.length,
        skipped_no_venue: skippedNoVenue,
        skipped_no_owner: skippedNoOwner,
        remaining,
        total_fish: totalFishAll,
        errors,
        angler_stats_updated: anglerStatsUpdated,
        angler_stats_failed: anglerStatsFailed,
        venue_stats_updated: venueStatsUpdated,
        venue_stats_failed: venueStatsFailed,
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
