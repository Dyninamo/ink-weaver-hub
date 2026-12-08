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

    const { venue_id } = await req.json()
    if (!venue_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'venue_id is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 278: the maths is public.recompute_venue_stats (one copy, also run by the trigger on
    // session_summaries). It applies 271 (a fixture venue has no figures; fixture users are not
    // counted) and 275, and removes the row when the venue has no diary sessions left.
    const { data: r, error: rpcErr } = await supabase.rpc('recompute_venue_stats', { p_venue: venue_id })
    if (rpcErr) {
      return new Response(
        JSON.stringify({ success: false, error: `Recompute failed: ${rpcErr.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (r?.action === 'test_fixture') {
      return new Response(
        JSON.stringify({ success: true, test_fixture: true, message: 'Test fixture: nothing written' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const has = r?.action === 'upserted'

    return new Response(
      JSON.stringify({
        success: true,
        total_diary_sessions: has ? r.total_diary_sessions : 0,
        total_anglers: has ? r.total_anglers : 0,
        mean_catch_rate: has ? r.mean_catch_rate ?? null : null,
        mean_fish_per_hour: has ? r.mean_fish_per_hour ?? null : null,
        diary_date_range: has ? r.diary_date_range : null,
        ...(has ? {} : { figures_removed: r?.action === 'deleted', figures_cleared: r?.action === 'zeroed' }),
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
