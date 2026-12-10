import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser } from "../_shared/user_auth.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";
import { loadTestFixtures } from "../_shared/test_fixtures.ts";
// 278: the summary write, the practice rule and the figure refresh are shared with batch-recompute.
import { writeSessionSummary, refreshFigures } from "../_shared/session_summary_write.ts";
import { readJsonBody, badBodyResponse } from '../_shared/body.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ===== MAIN HANDLER =====

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  let isAdminCaller = false; // 306 S9: read by the outer catch
  try {
    // Per prompt 201 §2.2: dual-path auth.
    // Path A — admin (backfill / ops): bypass user-ownership check below.
    // Path B — regular user: standard requireUser gate.
    let user: { id: string; email?: string } | null = null;
    let isAdmin = false;
    const admin = await requireAdmin(req);
    if (admin.ok) {
      isAdmin = true;
      isAdminCaller = true;
    } else {
      const userAuth = await requireUser(req, corsHeaders);
      if (userAuth.error) return userAuth.error;
      user = userAuth.user;
    }

    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    )

    const { session_id } = await readJsonBody(req)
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

    // 304: one plain answer for "no such session" and "not yours" (same status, no database
    // text), and a session with no owner may be recomputed by an admin only.
    const notFoundOrNotYours = () => new Response(
      JSON.stringify({ success: false, error: 'not found or not yours' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
    if (sessErr || !session) {
      if (sessErr) console.error(`[compute-session-summary] session read: ${sessErr.message}`)
      return notFoundOrNotYours()
    }
    if (!isAdmin && (session as any).user_id !== user!.id) return notFoundOrNotYours()

    // 2. Write (or remove) the summary. 278: a session now at Home or at no venue loses the summary
    // it had, and the venue a session left is refreshed as well as the one it joined.
    const fixtures = await loadTestFixtures(supabase)
    const result = await writeSessionSummary(supabase, session, fixtures)

    // 3. CASCADE: angler figures (owner + venue), then venue figures, for every venue touched.
    // 271: a test session keeps its own summary row but touches no shared figure (result.affected is empty).
    const figures = await refreshFigures(supabase, result.affected)
    if (figures.anglerFailed > 0 || figures.venueFailed > 0) {
      console.error(`[compute-session-summary] figures not fully refreshed for session ${session_id}: ${JSON.stringify(figures)}`)
    }

    if (result.status !== 'written') {
      // 269: Home is practice and counts toward no venue; a name that matches no venue counts toward none either.
      console.log(`[compute-session-summary] ${result.status === 'practice' ? 'Practice session' : 'No venue match for session'} ${session_id} (venue_name="${session.venue_name}"); no venue stats${result.summaryDeleted ? `; summary at ${result.oldVenueId} removed` : ''}`)
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    const moved = result.oldVenueId && result.oldVenueId !== result.venueId ? { previous_venue_id: result.oldVenueId } : {}

    if (result.testSession) {
      console.log(`[compute-session-summary] Test session ${session_id}; angler and venue stats skipped`)
      return new Response(
        JSON.stringify({ success: true, summary_id: result.summaryId, weather_periods: result.weatherPeriods, total_fish: result.totalFish, test_session: true, ...moved }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({
        success: true,
        summary_id: result.summaryId,
        weather_periods: result.weatherPeriods,
        total_fish: result.totalFish,
        ...moved,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: unknown) {
    const badBody = badBodyResponse(err, corsHeaders);
    if (badBody) return badBody;
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error('compute-session-summary error:', err)
    return new Response(
      // 306 S9: the detail goes to the log; only an admin gets it back.
      JSON.stringify({ success: false, error: isAdminCaller ? (err instanceof Error ? err.message : String(err)) : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
