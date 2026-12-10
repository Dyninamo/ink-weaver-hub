import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { requireEnv, envErrorResponse } from "../_shared/env.ts";
import { requireUser, forbiddenResponse } from "../_shared/user_auth.ts";
import { readJsonBody, badBodyResponse } from '../_shared/body.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const headers = { ...corsHeaders, 'Content-Type': 'application/json' }

  try {
    // Per prompt 190: require authenticated user
    const auth = await requireUser(req, corsHeaders);
    if (auth.error) return auth.error;
    const user = auth.user;

    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    )

    const { user_id, fish_id } = await readJsonBody(req)

    if (!user_id || !fish_id) {
      return new Response(JSON.stringify({ error: 'user_id and fish_id required' }), { status: 400, headers })
    }

    if (user_id !== user.id) {
      return forbiddenResponse('Forbidden — user_id mismatch', corsHeaders);
    }

    // Resolve profile
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('profile_id')
      .eq('id', user_id)
      .single()

    if (!profile) {
      return new Response(JSON.stringify({ error: 'Profile not found' }), { status: 404, headers })
    }

    // Check fish exists and is active
    const { data: fish } = await supabase
      .from('notable_fish')
      .select('fish_id, profile_id, n_witnesses, confidence_score, verification_tier')
      .eq('fish_id', fish_id)
      .eq('is_active', true)
      .single()

    if (!fish) {
      return new Response(JSON.stringify({ error: 'Notable fish not found' }), { status: 404, headers })
    }

    // Cannot witness your own fish
    if (fish.profile_id === profile.profile_id) {
      return new Response(JSON.stringify({ error: 'Cannot witness your own fish' }), { status: 400, headers })
    }

    // Insert witness (unique constraint prevents duplicates)
    const { error: witnessError } = await supabase
      .from('fish_witnesses')
      .insert({ fish_id, profile_id: profile.profile_id })

    if (witnessError) {
      if (witnessError.code === '23505') {
        return new Response(JSON.stringify({ error: 'Already witnessed' }), { status: 409, headers })
      }
      console.error('witness insert failed:', witnessError)
      return new Response(JSON.stringify({ error: 'Internal error' }), { status: 500, headers })
    }

    // Atomic increment via Postgres RPC (per prompt 196).
    // Returns the post-increment values so we never act on stale reads.
    const { data: incResult, error: incError } = await supabase
      .rpc('increment_notable_fish_witnesses', { p_fish_id: fish_id })
      .single<{ n_witnesses: number; confidence_score: number; verification_tier: number }>()

    if (incError || !incResult) {
      console.error('witness increment failed:', incError)
      return new Response(
        JSON.stringify({ error: 'Internal error' }),
        { status: 500, headers }
      )
    }

    const newCount = incResult.n_witnesses
    const newScore = incResult.confidence_score
    const newTier  = incResult.verification_tier

    return new Response(JSON.stringify({
      fish_id,
      n_witnesses: newCount,
      confidence_score: newScore,
      verification_tier: newTier
    }), { headers })

  } catch (err) {
    const badBody = badBodyResponse(err, corsHeaders);
    if (badBody) return badBody;
    const envResp = envErrorResponse(err, corsHeaders);
    if (envResp) return envResp;
    console.error('witness-notable-fish error:', err)
    return new Response(JSON.stringify({ error: 'Internal error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
