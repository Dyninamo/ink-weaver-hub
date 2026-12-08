import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireAdmin } from "../_shared/admin_auth.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return new Response(JSON.stringify({ error: auth.error }), {
      status: auth.status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    )

    const { user_id, venue_id } = await req.json()
    if (!user_id || !venue_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'user_id and venue_id are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 278: the maths is public.recompute_angler_venue_stats (one copy, also run by the trigger on
    // session_summaries). It applies 271 (fixtures get no row) and removes the row when the angler
    // has no sessions left at the venue.
    const { data: r, error: rpcErr } = await supabase.rpc('recompute_angler_venue_stats', { p_user: user_id, p_venue: venue_id })
    if (rpcErr) {
      return new Response(
        JSON.stringify({ success: false, error: `Recompute failed: ${rpcErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (r?.action === 'test_fixture') {
      return new Response(
        JSON.stringify({ success: true, test_fixture: true, total_sessions: 0, catch_rate: 0, general_ability: null, message: 'Test fixture: nothing written' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (r?.action !== 'upserted') {
      return new Response(
        JSON.stringify({ success: true, total_sessions: 0, catch_rate: 0, general_ability: null, message: 'No sessions found', figures_removed: (r?.rows ?? 0) > 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({
        success: true,
        total_sessions: r.total_sessions,
        catch_rate: r.catch_rate,
        fish_per_hour: r.fish_per_hour,
        general_ability: r.general_ability ?? null,
        technique_stats: r.technique_stats,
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
